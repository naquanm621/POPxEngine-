import crypto from 'crypto';
import { createApp } from './app.js';
import { createMemoryStore, createRedisStore } from './services/idempotencyStore.js';

/**
 * Builds the API from environment variables. Shared by the long-running
 * server (index.js) and the Vercel function (api/index.js).
 */
export function createAppFromEnv(env = process.env) {
  // Redis if configured, otherwise in-memory. On Vercel, memory is per
  // function instance, so set REDIS_URL if duplicate protection must hold
  // across instances.
  const store = env.REDIS_URL ? createRedisStore(env.REDIS_URL) : createMemoryStore();

  // The vault secret signs inspector binders. In production it must be set
  // and stay the same, or binders stop verifying.
  let vaultSecret = env.VAULT_SECRET;
  if (!vaultSecret) {
    if (env.NODE_ENV === 'production') {
      throw new Error('VAULT_SECRET is not set. Add it to the environment variables.');
    }
    vaultSecret = crypto.randomBytes(32).toString('hex');
    console.warn('[Vault] No VAULT_SECRET set: using a random one. Binders stop verifying after a restart.');
  }

  return { app: createApp({ store, vaultSecret }), store };
}
