import crypto from 'crypto';

const LOCK_TTL_SEC = 30;
const COMPLETED_TTL_SEC = 24 * 60 * 60;

// Thrown for bad input, so the route can answer 400 instead of 500.
export class ValidationError extends Error {}

// Two submissions that mean the same event must produce the same hash, so
// trim and lower-case the title and fix the amount to 2 decimals.
export function normalizePayload(userId, eventData) {
  if (typeof userId !== 'string' || !userId.trim()) {
    throw new ValidationError('Invalid or missing userId');
  }
  if (!eventData || typeof eventData !== 'object') {
    throw new ValidationError('Invalid eventData payload');
  }
  if (typeof eventData.title !== 'string' || !eventData.title.trim()) {
    throw new ValidationError('Invalid or missing event title');
  }

  const amount = Number(eventData.amount ?? 0);
  if (!Number.isFinite(amount) || amount < 0) {
    throw new ValidationError('Invalid amount: must be a non-negative number');
  }

  const date = String(eventData.date ?? '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`))) {
    throw new ValidationError('Invalid date: must be a real date in YYYY-MM-DD format');
  }

  return {
    userId: userId.trim(),
    title: eventData.title.trim().toLowerCase(),
    amount: amount.toFixed(2),
    date,
  };
}

function hashPayload(payload) {
  return crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex');
}

/**
 * Runs `task` at most once per unique (user, event) payload, even if the
 * same submission arrives twice at the same moment (double-click, retry,
 * two servers).
 */
export async function executeIdempotentTask(store, userId, rawPayload, task) {
  const normalized = normalizePayload(userId, rawPayload);

  // {userId} is a Redis Cluster hash tag: all of a user's keys land on one node.
  const key = `idempotency:{${normalized.userId}}:${hashPayload(normalized)}`;
  const lockToken = `lock:${crypto.randomUUID()}`;

  // 1. Try to take the lock. Only one caller can win this.
  if (!(await store.acquire(key, lockToken, LOCK_TTL_SEC))) {
    const state = await store.get(key);
    if (state === null) {
      // The lock expired between our two calls.
      return { status: 'TRANSIENT_COLLISION', message: 'Lock just expired. Retry with backoff.' };
    }
    if (state === 'COMPLETED') {
      return { status: 'COMPLETED', message: 'Event has already been successfully processed.' };
    }
    return { status: 'IN_PROGRESS', message: 'This event is already being processed.' };
  }

  try {
    // 2. Do the work.
    const data = await task(normalized);

    // 3. Mark it done, so repeats within 24h are ignored.
    if (!(await store.completeIfOwner(key, lockToken, COMPLETED_TTL_SEC))) {
      console.warn(`[Idempotency] Task outlived its ${LOCK_TTL_SEC}s lock: ${key}`);
    }
    return { status: 'SUCCESS', data };
  } catch (err) {
    // 4. On failure, free the lock so the user can retry right away.
    try {
      await store.releaseIfOwner(key, lockToken);
    } catch (cleanupErr) {
      console.error(`[Idempotency] Failed to release ${key}:`, cleanupErr);
    }
    throw err;
  }
}
