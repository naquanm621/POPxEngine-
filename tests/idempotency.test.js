import { describe, it, expect, vi } from 'vitest';
import { createMemoryStore } from '../services/idempotencyStore.js';
import { executeIdempotentTask } from '../services/idempotencyService.js';

const event = { title: 'Rooftop Party', amount: 20, date: '2027-03-01' };

describe('executeIdempotentTask', () => {
  it('runs the task once when the same submission arrives twice at the same moment', async () => {
    const store = createMemoryStore();
    let release;
    const task = vi.fn(() => new Promise((resolve) => (release = () => resolve({ ok: true }))));

    const first = executeIdempotentTask(store, 'u1', event, task);
    const second = await executeIdempotentTask(store, 'u1', event, task);
    release();

    expect(second.status).toBe('IN_PROGRESS');
    expect((await first).status).toBe('SUCCESS');
    expect(task).toHaveBeenCalledTimes(1);
    expect((await executeIdempotentTask(store, 'u1', event, task)).status).toBe('COMPLETED');
  });

  it('frees the lock when the task fails, so a retry can run', async () => {
    const store = createMemoryStore();
    await expect(
      executeIdempotentTask(store, 'u1', event, async () => {
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    const retry = await executeIdempotentTask(store, 'u1', event, async () => 'ok');
    expect(retry).toEqual({ status: 'SUCCESS', data: 'ok' });
  });

  it('does not let a worker whose lock expired overwrite the new owner', async () => {
    let now = 0;
    const store = createMemoryStore({ now: () => now });
    let finishSlow;
    const slow = executeIdempotentTask(store, 'u1', event, () => new Promise((r) => (finishSlow = r)));

    await vi.waitFor(() => expect(finishSlow).toBeTypeOf('function'));
    now += 31_000; // the slow worker's 30s lock expires
    let finishFast;
    const fast = executeIdempotentTask(store, 'u1', event, () => new Promise((r) => (finishFast = r)));

    await vi.waitFor(() => expect(finishFast).toBeTypeOf('function'));
    finishSlow('late'); // completes after losing its lock: must not mark COMPLETED
    await slow;
    expect(await executeIdempotentTask(store, 'u1', event, async () => 'x')).toMatchObject({ status: 'IN_PROGRESS' });

    finishFast('fresh');
    expect((await fast).status).toBe('SUCCESS');
  });
});

describe('memory store', () => {
  it('expires keys after their TTL', async () => {
    let now = 0;
    const store = createMemoryStore({ now: () => now });
    expect(await store.acquire('k', 't', 30)).toBe(true);
    expect(await store.acquire('k', 't2', 30)).toBe(false);
    now = 30_000;
    expect(await store.get('k')).toBeNull();
    expect(await store.acquire('k', 't2', 30)).toBe(true);
  });

  it('only the owner can complete or release', async () => {
    const store = createMemoryStore();
    await store.acquire('k', 'mine', 30);
    expect(await store.releaseIfOwner('k', 'theirs')).toBe(false);
    expect(await store.completeIfOwner('k', 'theirs', 60)).toBe(false);
    expect(await store.completeIfOwner('k', 'mine', 60)).toBe(true);
    expect(await store.get('k')).toBe('COMPLETED');
  });
});
