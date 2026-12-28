import 'dotenv/config';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import express from 'express';
import { createApp } from './app.js';
import { createMemoryStore, createRedisStore } from './services/idempotencyStore.js';

const isProduction = process.env.NODE_ENV === 'production';

// Redis if configured, otherwise in-memory (fine for one server and demos).
const store = process.env.REDIS_URL ? createRedisStore(process.env.REDIS_URL) : createMemoryStore();

// The vault secret signs inspector binders. In production it must be set and
// stay the same across restarts, or old binders stop verifying.
let vaultSecret = process.env.VAULT_SECRET;
if (!vaultSecret) {
  if (isProduction) {
    console.error('VAULT_SECRET is required in production.');
    process.exit(1);
  }
  vaultSecret = crypto.randomBytes(32).toString('hex');
  console.warn('[Vault] No VAULT_SECRET set: using a random one. Binders stop verifying after a restart.');
}

const app = createApp({ store, vaultSecret });

// Serve the built frontend (npm run build) from the same server.
const webDist = path.join(path.dirname(fileURLToPath(import.meta.url)), 'web', 'dist');
if (fs.existsSync(webDist)) {
  app.use(express.static(webDist));
  app.get('/{*path}', (req, res) => res.sendFile(path.join(webDist, 'index.html')));
}

const port = Number(process.env.PORT) || 3001;
app.listen(port, () => console.log(`PopEngine API on http://localhost:${port} (store: ${store.kind})`));
