import { describe, it, expect, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { createMemoryStore } from '../services/idempotencyStore.js';
import { canonicalJson } from '../services/receiptsVaultService.js';

const SECRET = 'test-secret';
const plusDays = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

function makeApp(fetchImpl = vi.fn()) {
  return createApp({ store: createMemoryStore(), vaultSecret: SECRET, fetchImpl });
}

describe('server basics', () => {
  it('reports health', async () => {
    const res = await request(makeApp()).get('/api/health');
    expect(res.body).toEqual({ status: 'ok', store: 'memory' });
  });

  it('answers 400 to malformed JSON, not 500', async () => {
    const res = await request(makeApp())
      .post('/api/checkin/guest-checkin')
      .set('Content-Type', 'application/json')
      .send('{"name": ');
    expect(res.status).toBe(400);
  });

  it('no longer has the fake autonomous filing endpoint', async () => {
    const res = await request(makeApp())
      .post('/api/permits/nyc/submit-autonomous')
      .send({ userEmail: 'a@b.co', userPassword: 'x', eventData: {} });
    expect(res.status).toBe(404);
  });
});

describe('guest check-in', () => {
  const checkIn = (app, body) => request(app).post('/api/checkin/guest-checkin').send(body);

  it('issues a pass and counts per event, starting from zero', async () => {
    const app = makeApp();
    const a = await checkIn(app, { name: 'Alex', contact: 'alex@example.com' });
    const b = await checkIn(app, { name: 'Sam', contact: '+1 (555) 123-4567' });
    const other = await checkIn(app, { name: 'Kai', contact: 'kai@example.com', eventId: 'OTHER' });
    expect(a.status).toBe(201);
    expect(a.body.guestPass).toMatchObject({ name: 'Alex', status: 'CHECKED_IN' });
    expect(a.body.guestPass).not.toHaveProperty('contact');
    expect([a.body.liveCount, b.body.liveCount, other.body.liveCount]).toEqual([1, 2, 1]);
    expect((await request(app).get('/api/checkin/stats')).body.liveCount).toBe(2);
  });

  it('gives the same guest a different, unguessable pass each time', async () => {
    const app = makeApp();
    const body = { name: 'Alex', contact: 'alex@example.com' };
    const [a, b] = await Promise.all([checkIn(app, body), checkIn(app, body)]);
    expect(a.body.guestPass.passId).toMatch(/^POP-[0-9A-F]{8}$/);
    expect(a.body.guestPass.passId).not.toBe(b.body.guestPass.passId);
  });

  it.each([
    [{ contact: 'a@b.co' }, 'missing name'],
    [{ name: '   ', contact: 'a@b.co' }, 'blank name'],
    [{ name: 'x'.repeat(81), contact: 'a@b.co' }, 'name too long'],
    [{ name: 'Alex', contact: 'not-an-email' }, 'bad contact'],
    [{ name: 'Alex', contact: { $gt: '' } }, 'object as contact'],
  ])('rejects %j (%s)', async (body) => {
    expect((await checkIn(makeApp(), body)).status).toBe(400);
  });
});

describe('event onboarding (idempotent)', () => {
  const submit = (app, eventData, userId = 'user-1') =>
    request(app).post('/api/onboarding/submit-event').send({ userId, eventData });
  const event = { title: 'Rooftop Party', amount: 20, date: '2027-03-01' };

  it('processes once, then ignores the same event re-sent with different casing', async () => {
    const app = makeApp();
    const first = await submit(app, event);
    const again = await submit(app, { ...event, title: '  ROOFTOP party ', amount: '20.00' });
    expect(first.status).toBe(201);
    expect(first.body.data.eventId).toMatch(/^evt_/);
    expect(again.status).toBe(200);
    expect(again.body.code).toBe('DUPLICATE_IGNORED');
  });

  it('treats a different user as a different submission', async () => {
    const app = makeApp();
    await submit(app, event, 'user-1');
    expect((await submit(app, event, 'user-2')).status).toBe(201);
  });

  it.each([
    [{ ...event, date: '03/01/2027' }],
    [{ ...event, date: '2027-02-30x' }],
    [{ ...event, title: '' }],
    [{ ...event, amount: 'lots' }],
    [{ ...event, amount: -5 }],
    [null],
  ])('answers 400 (not 500) for bad input %j', async (bad) => {
    const res = await submit(makeApp(), bad);
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('INVALID_INPUT');
  });

  it('rejects a missing userId with 400', async () => {
    const res = await request(makeApp()).post('/api/onboarding/submit-event').send({ eventData: event });
    expect(res.status).toBe(400);
  });
});

describe('park discovery', () => {
  const okFetch = () =>
    vi.fn(async () => ({
      ok: true,
      // Shape of a real row from the dataset (geometry left out).
      json: async () => [
        { system: 'B073-EVENTAREA-3256', omppropid: 'B073-ZN08', gispropnum: 'B073', name: 'Parkside Avenue Sidewalks', propertyname: 'Prospect Park', areatype: 'Sidewalk', acres: '1.11317621', zipcode: '11215' },
      ],
    }));

  it('maps NYC Open Data results', async () => {
    const fetchImpl = okFetch();
    const res = await request(makeApp(fetchImpl)).get('/api/permits/nyc/discover?borough=m');
    expect(res.status).toBe(200);
    expect(res.body.spaces[0]).toEqual({
      locationId: 'B073-EVENTAREA-3256',
      parkName: 'Prospect Park',
      areaName: 'Parkside Avenue Sidewalks',
      borough: 'Manhattan',
      type: 'Sidewalk',
      acres: 1.11,
      zipcode: '11215',
    });
    const url = new URL(fetchImpl.mock.calls[0][0]);
    expect(url.searchParams.get('$where')).toBe("upper(borough)='M'");
  });

  it.each(["M' OR 1=1 --", 'Manhattan', '', 'MM'])('blocks %j before it reaches the query', async (borough) => {
    const fetchImpl = okFetch();
    const res = await request(makeApp(fetchImpl)).get(`/api/permits/nyc/discover?borough=${encodeURIComponent(borough)}`);
    expect(res.status).toBe(400);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('caps the limit at 50', async () => {
    const fetchImpl = okFetch();
    await request(makeApp(fetchImpl)).get('/api/permits/nyc/discover?borough=Q&limit=100000');
    expect(new URL(fetchImpl.mock.calls[0][0]).searchParams.get('$limit')).toBe('50');
  });

  it('answers 502 when NYC Open Data fails or is unreachable', async () => {
    const down = vi.fn(async () => ({ ok: false, status: 503 }));
    const offline = vi.fn(async () => {
      throw new TypeError('fetch failed');
    });
    expect((await request(makeApp(down)).get('/api/permits/nyc/discover?borough=B')).status).toBe(502);
    expect((await request(makeApp(offline)).get('/api/permits/nyc/discover?borough=B')).status).toBe(502);
  });
});

describe('compliance and permit packet', () => {
  const goodInsurance = { perOccurrence: 1_000_000, aggregate: 2_000_000, cityNamedAdditionalInsured: true };

  it('evaluates the rules', async () => {
    const res = await request(makeApp())
      .post('/api/permits/nyc/evaluate-compliance')
      .send({ expectedAttendance: 150, leadTimeDays: 25, insurance: { ...goodInsurance, aggregate: 500 } });
    expect(res.status).toBe(200);
    expect(res.body.rules).toMatchObject({ requiresSpecialEventPermit: true, leadTimeCompliant: true });
    expect(res.body.rules.leadTimeWarning).toMatch(/30\+ days/);
    expect(res.body.insurance.isCompliant).toBe(false);
  });

  it('treats exactly 20 guests as not needing a special event permit', async () => {
    const res = await request(makeApp())
      .post('/api/permits/nyc/evaluate-compliance')
      .send({ expectedAttendance: 20, leadTimeDays: 40 });
    expect(res.body.rules.requiresSpecialEventPermit).toBe(false);
  });

  it.each([
    [{}],
    [{ expectedAttendance: 'many', leadTimeDays: 30 }],
    [{ expectedAttendance: 50 }],
    [{ expectedAttendance: 50, eventDate: '2020-01-01' }],
  ])('rejects %j with 400', async (body) => {
    expect((await request(makeApp()).post('/api/permits/nyc/evaluate-compliance').send(body)).status).toBe(400);
  });

  it('builds a ready packet and points to the official portals', async () => {
    const res = await request(makeApp())
      .post('/api/permits/nyc/permit-packet')
      .send({ eventName: 'Market', eventDate: plusDays(40), expectedAttendance: 150, hasAmplifiedSound: true, insurance: goodInsurance });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('READY_TO_FILE');
    expect(res.body.checklist.map((c) => c.id)).toEqual(['special-event-permit', 'lead-time', 'insurance', 'sound']);
    expect(res.body.nextStep.links.parksPermits).toBe('https://www.nycgovparks.org/permits');
    expect(JSON.stringify(res.body)).not.toMatch(/password|referenceId|NYC-EAPPLY/i);
  });

  it('flags a late event with no insurance', async () => {
    const res = await request(makeApp())
      .post('/api/permits/nyc/permit-packet')
      .send({ eventName: 'Market', eventDate: plusDays(10), expectedAttendance: 150 });
    expect(res.body.status).toBe('NEEDS_ATTENTION');
    const byId = Object.fromEntries(res.body.checklist.map((c) => [c.id, c.status]));
    expect(byId).toMatchObject({ 'lead-time': 'blocked', insurance: 'missing' });
  });

  it('requires an event name', async () => {
    const res = await request(makeApp())
      .post('/api/permits/nyc/permit-packet')
      .send({ eventDate: plusDays(40), expectedAttendance: 10 });
    expect(res.status).toBe(400);
  });
});

describe('inspector vault', () => {
  const sign = (app, permits = [{ permitId: 'P-1' }]) =>
    request(app)
      .post('/api/permits/nyc/inspector-vault')
      .send({ eventData: { eventId: 'E1', eventName: 'Market', expectedAttendance: 150 }, permits });
  const verify = (app, payload, signature) =>
    request(app).post('/api/permits/nyc/verify-vault').send({ payload, signature });

  it('signs a binder that verifies as issued', async () => {
    const app = makeApp();
    const { body } = await sign(app);
    expect(body.status).toBe('SIGNED');
    expect((await verify(app, body.binder.payload, body.binder.signature)).body.verified).toBe(true);
  });

  it('does not invent approvals: unknown permit status stays UNCONFIRMED', async () => {
    const { body } = await sign(makeApp());
    expect(body.binder.payload.permits[0].status).toBe('UNCONFIRMED');
  });

  it('fails verification when any field is edited', async () => {
    const app = makeApp();
    const { payload, signature } = (await sign(app)).body.binder;
    const edited = { ...payload, event: { ...payload.event, expectedAttendance: 650 } };
    expect((await verify(app, edited, signature)).body.verified).toBe(false);
  });

  it('cannot be forged by recomputing a plain SHA-256 hash', async () => {
    const crypto = await import('crypto');
    const app = makeApp();
    const { payload } = (await sign(app)).body.binder;
    const forged = { ...payload, permits: [{ ...payload.permits[0], status: 'APPROVED' }] };
    // The attacker knows the exact format (canonical JSON), just not the secret.
    const plainHash = crypto.createHash('sha256').update(canonicalJson(forged)).digest('hex');
    expect((await verify(app, forged, plainHash)).body.verified).toBe(false);
  });

  it('still verifies when the same data arrives with keys in another order', async () => {
    const app = makeApp();
    const { payload, signature } = (await sign(app)).body.binder;
    const reordered = Object.fromEntries(Object.entries(payload).reverse());
    expect((await verify(app, reordered, signature)).body.verified).toBe(true);
  });

  it('rejects binders signed with another secret', async () => {
    const other = createApp({ store: createMemoryStore(), vaultSecret: 'other-secret', fetchImpl: vi.fn() });
    const { payload, signature } = (await sign(other)).body.binder;
    expect((await verify(makeApp(), payload, signature)).body.verified).toBe(false);
  });

  it.each(['', 'zz', 'a'.repeat(63), 'g'.repeat(64)])('treats malformed signature %j as invalid', async (sig) => {
    const app = makeApp();
    const { payload } = (await sign(app)).body.binder;
    const res = await verify(app, payload, sig || 'x');
    expect(res.body.verified).toBe(false);
  });

  it('requires an event ID to sign', async () => {
    const res = await request(makeApp()).post('/api/permits/nyc/inspector-vault').send({ eventData: {} });
    expect(res.status).toBe(400);
  });
});
