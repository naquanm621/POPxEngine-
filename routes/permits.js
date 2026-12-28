import express from 'express';
import { discoverNycParkSpaces, parseBorough, UpstreamError, BOROUGHS } from '../services/nycParksService.js';
import { evaluateCompliance } from '../services/permitRules.js';
import { buildPermitPacket } from '../services/permitPacketService.js';
import { generateInspectorBinder, verifySignature } from '../services/receiptsVaultService.js';

export function permitsRouter({ vaultSecret, fetchImpl }) {
  const router = express.Router();

  // 1. Find NYC Parks properties in a borough.
  router.get('/nyc/discover', async (req, res) => {
    const borough = parseBorough(req.query.borough);
    if (!borough) {
      return res.status(400).json({
        error: `borough must be one of ${Object.keys(BOROUGHS).join(', ')}`,
        boroughs: BOROUGHS,
      });
    }
    try {
      const spaces = await discoverNycParkSpaces(borough, { limit: req.query.limit, fetchImpl });
      return res.json({ status: 'SUCCESS', spaces });
    } catch (err) {
      if (err instanceof UpstreamError) return res.status(502).json({ error: err.message });
      throw err;
    }
  });

  // 2. Check attendance, lead time and insurance against the rules.
  router.post('/nyc/evaluate-compliance', (req, res) => {
    const result = evaluateCompliance(req.body);
    if (result.errors) return res.status(400).json({ errors: result.errors });
    return res.json({ status: 'EVALUATED', ...result });
  });

  // 3. Build the permit packet the organizer takes to the city's portal.
  //    (This replaced an endpoint that took the user's city password, filled
  //    a form on a government site and reported a made-up reference number.)
  router.post('/nyc/permit-packet', (req, res) => {
    const packet = buildPermitPacket(req.body);
    if (packet.errors) return res.status(400).json({ errors: packet.errors });
    return res.json(packet);
  });

  // 4. Sign an inspector binder.
  router.post('/nyc/inspector-vault', (req, res) => {
    const { eventData, permits } = req.body ?? {};
    if (!eventData?.eventId) {
      return res.status(400).json({ error: 'eventData.eventId is required.' });
    }
    return res.status(201).json({ status: 'SIGNED', binder: generateInspectorBinder(eventData, permits, vaultSecret) });
  });

  // 5. Check a binder on site: was it issued by us, and is it unchanged?
  router.post('/nyc/verify-vault', (req, res) => {
    const { payload, signature } = req.body ?? {};
    if (!payload || typeof payload !== 'object' || !signature) {
      return res.status(400).json({ error: 'payload and signature are required.' });
    }
    const verified = verifySignature(payload, signature, vaultSecret);
    return res.json({
      verified,
      message: verified
        ? 'Signature valid: this binder was issued by PopEngine and has not been changed.'
        : 'Signature invalid: this binder was changed or was not issued by PopEngine.',
    });
  });

  return router;
}
