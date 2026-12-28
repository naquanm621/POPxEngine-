import express from 'express';
import crypto from 'crypto';
import { executeIdempotentTask, ValidationError } from '../services/idempotencyService.js';

export function onboardingRouter({ store }) {
  const router = express.Router();

  router.post('/submit-event', async (req, res) => {
    const { userId, eventData } = req.body ?? {};

    try {
      const result = await executeIdempotentTask(store, userId, eventData, async (event) => ({
        eventId: `evt_${crypto.randomUUID()}`,
        ...event,
      }));

      switch (result.status) {
        case 'SUCCESS':
          return res.status(201).json(result);
        case 'COMPLETED':
          return res.status(200).json({ message: result.message, code: 'DUPLICATE_IGNORED' });
        default: // IN_PROGRESS, TRANSIENT_COLLISION
          return res.status(409).json({ message: result.message, code: result.status });
      }
    } catch (error) {
      if (error instanceof ValidationError) {
        return res.status(400).json({ error: error.message, code: 'INVALID_INPUT' });
      }
      console.error('[Onboarding]', error);
      return res.status(500).json({ error: 'Could not process the event.', code: 'PROCESSING_FAILED' });
    }
  });

  return router;
}
