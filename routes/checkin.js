import express from 'express';
import crypto from 'crypto';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE = /^\+?[\d\s().-]{7,20}$/;

export function checkinRouter() {
  const router = express.Router();

  // Live counts per event. In memory: resets on restart, and each server
  // instance counts separately. A real deployment would keep this in Redis.
  const counts = new Map();

  router.post('/guest-checkin', (req, res) => {
    const { name, contact, eventId = 'POP_NYC_01', zone = 'LOUNGE_01' } = req.body ?? {};

    if (typeof name !== 'string' || !name.trim() || name.length > 80) {
      return res.status(400).json({ error: 'A name (up to 80 characters) is required.' });
    }
    const cleanContact = typeof contact === 'string' ? contact.trim() : '';
    if (!EMAIL.test(cleanContact) && !PHONE.test(cleanContact)) {
      return res.status(400).json({ error: 'Enter a valid email address or phone number.' });
    }

    const liveCount = (counts.get(eventId) ?? 0) + 1;
    counts.set(eventId, liveCount);

    // Random, not derived from the guest's details: a pass ID shouldn't be
    // guessable from someone's name and email.
    const passId = `POP-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

    // No name or contact in the logs: they're personal data.
    console.log(`[CHECK-IN] ${eventId} pass ${passId} | total ${liveCount}`);

    return res.status(201).json({
      success: true,
      guestPass: {
        passId,
        name: name.trim(),
        eventId,
        zone,
        timestamp: new Date().toISOString(),
        status: 'CHECKED_IN',
      },
      liveCount,
    });
  });

  router.get('/stats', (req, res) => {
    const eventId = String(req.query.eventId ?? 'POP_NYC_01');
    res.json({ eventId, liveCount: counts.get(eventId) ?? 0 });
  });

  return router;
}
