import express from 'express';
import { checkinRouter } from './routes/checkin.js';
import { onboardingRouter } from './routes/onboarding.js';
import { permitsRouter } from './routes/permits.js';

/**
 * Builds the API. Everything it depends on is passed in, so tests can use
 * an in-memory store, a fixed secret and a fake fetch.
 */
export function createApp({ store, vaultSecret, fetchImpl = fetch }) {
  if (!vaultSecret) throw new Error('createApp needs a vaultSecret');

  const app = express();
  app.use(express.json({ limit: '100kb' }));

  app.get('/api/health', (req, res) => res.json({ status: 'ok', store: store.kind }));
  app.use('/api/checkin', checkinRouter());
  app.use('/api/onboarding', onboardingRouter({ store }));
  app.use('/api/permits', permitsRouter({ vaultSecret, fetchImpl }));

  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

  // Express 5 sends errors thrown in async handlers here.
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'Request body is not valid JSON.' });
    }
    console.error('[Server Error]', err);
    res.status(500).json({ error: 'Internal server error' });
  });

  return app;
}
