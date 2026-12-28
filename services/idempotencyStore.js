import Redis from 'ioredis';

// The idempotency guard needs three atomic operations. Redis does them with
// SET NX and two small Lua scripts; the in-memory store does the same thing
// for one process, so the app runs (and tests run) without a Redis server.
//
//   acquire(key, token, ttlSec)        -> true if the key was free
//   get(key)                           -> current value or null
//   completeIfOwner(key, token, ttl)   -> true if we still held the lock
//   releaseIfOwner(key, token)         -> true if we still held the lock

// Only release the lock if the token still matches: if our 30s lock
// expired and another worker took it, we must not delete *their* lock.
const RELEASE_LOCK_LUA = `
  if redis.call("get", KEYS[1]) == ARGV[1] then
    return redis.call("del", KEYS[1])
  else
    return 0
  end
`;

// Same idea for marking the task done: PROCESSING -> COMPLETED, owner only.
const COMPLETE_EVENT_LUA = `
  if redis.call("get", KEYS[1]) == ARGV[1] then
    return redis.call("set", KEYS[1], "COMPLETED", "EX", ARGV[2])
  else
    return 0
  end
`;

export function createRedisStore(url) {
  const redis = new Redis(url, {
    maxRetriesPerRequest: 3,
    retryStrategy: (times) => Math.min(times * 50, 2000),
  });
  redis.on('error', (err) => console.error('[Redis Error]', err.message));

  return {
    kind: 'redis',
    async acquire(key, token, ttlSec) {
      return (await redis.set(key, token, 'NX', 'EX', ttlSec)) === 'OK';
    },
    get: (key) => redis.get(key),
    async completeIfOwner(key, token, ttlSec) {
      return Boolean(await redis.eval(COMPLETE_EVENT_LUA, 1, key, token, ttlSec));
    },
    async releaseIfOwner(key, token) {
      return Boolean(await redis.eval(RELEASE_LOCK_LUA, 1, key, token));
    },
    close: () => redis.quit(),
  };
}

export function createMemoryStore({ now = () => Date.now() } = {}) {
  const entries = new Map(); // key -> { value, expiresAt }

  const read = (key) => {
    const entry = entries.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= now()) {
      entries.delete(key);
      return null;
    }
    return entry.value;
  };
  const write = (key, value, ttlSec) => entries.set(key, { value, expiresAt: now() + ttlSec * 1000 });

  // No awaits between read and write, so each method is atomic in Node's
  // single-threaded event loop, like the Lua scripts are in Redis.
  return {
    kind: 'memory',
    async acquire(key, token, ttlSec) {
      if (read(key) !== null) return false;
      write(key, token, ttlSec);
      return true;
    },
    async get(key) {
      return read(key);
    },
    async completeIfOwner(key, token, ttlSec) {
      if (read(key) !== token) return false;
      write(key, 'COMPLETED', ttlSec);
      return true;
    },
    async releaseIfOwner(key, token) {
      if (read(key) !== token) return false;
      entries.delete(key);
      return true;
    },
    async close() {},
  };
}
