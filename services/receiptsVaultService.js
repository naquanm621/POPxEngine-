import crypto from 'crypto';

// Why HMAC and not a plain SHA-256 hash:
// a plain hash proves nothing. Anyone who edits the binder can recompute the
// hash of the edited version, and it will "verify". An HMAC mixes in a
// secret only the server knows, so only the server can produce a valid
// signature, and any edit to the payload breaks it.

/**
 * JSON with keys sorted at every level, so the same data always signs the
 * same way, whatever order the client sent the fields in.
 */
export function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value)
      .sort()
      .filter((k) => value[k] !== undefined)
      .map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

export function sign(payload, secret) {
  return crypto.createHmac('sha256', secret).update(canonicalJson(payload)).digest('hex');
}

export function verifySignature(payload, signature, secret) {
  if (typeof signature !== 'string' || !/^[0-9a-f]{64}$/i.test(signature)) return false;
  const expected = Buffer.from(sign(payload, secret), 'hex');
  // Constant-time compare, so response timing doesn't leak how much matched.
  return crypto.timingSafeEqual(expected, Buffer.from(signature, 'hex'));
}

/**
 * Builds an inspector binder: the event, its permits as the organizer
 * entered them, and a signature over both. The signature proves the binder
 * came from this server and hasn't changed since. It does not prove the city
 * approved anything, so permit statuses are recorded exactly as provided.
 */
export function generateInspectorBinder(event, permits, secret, now = new Date()) {
  const payload = {
    vaultId: `VAULT-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
    issuedAt: now.toISOString(),
    event: {
      eventId: String(event.eventId),
      eventName: event.eventName ?? null,
      location: event.location ?? null,
      expectedAttendance: event.expectedAttendance ?? null,
      organizerEmail: event.organizerEmail ?? null,
    },
    permits: (Array.isArray(permits) ? permits : []).map((p) => ({
      permitId: String(p.permitId ?? p.referenceId ?? ''),
      issuer: p.issuer ?? p.portal ?? 'NYC Parks',
      status: p.status ?? 'UNCONFIRMED',
      maxOccupancy: p.maxOccupancy ?? null,
      soundVariance: Boolean(p.soundVariance),
    })),
  };
  return { payload, signature: sign(payload, secret) };
}
