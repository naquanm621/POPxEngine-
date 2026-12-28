import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import http from 'http';
import request from 'supertest';

// Loads api/index.js fresh with the given environment, as Vercel would.
async function loadHandler(env) {
  vi.resetModules();
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
  const { default: handler } = await import('../api/index.js');
  return http.createServer(handler);
}

describe('Vercel function (api/index.js)', () => {
  beforeEach(() => vi.spyOn(console, 'error').mockImplementation(() => {}));
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('routes rewritten requests (/api?__path=...) to the Express app', async () => {
    const server = await loadHandler({ NODE_ENV: 'production', VAULT_SECRET: 's3cret' });
    expect((await request(server).get('/api?__path=health')).body.status).toBe('ok');

    const res = await request(server)
      .post('/api?__path=checkin/guest-checkin')
      .send({ name: 'Alex', contact: 'alex@example.com' });
    expect(res.status).toBe(201);
  });

  it('keeps the original query string next to __path', async () => {
    const fetchMock = vi.fn(async () => ({ ok: true, json: async () => [] }));
    vi.stubGlobal('fetch', fetchMock);
    const server = await loadHandler({ NODE_ENV: 'production', VAULT_SECRET: 's3cret' });
    const res = await request(server).get('/api?__path=permits/nyc/discover&borough=q&limit=5');
    expect(res.status).toBe(200);
    const url = new URL(fetchMock.mock.calls[0][0]);
    expect(url.searchParams.get('$where')).toBe("upper(borough)='Q'");
    expect(url.searchParams.get('$limit')).toBe('5');
  });

  it('also works if Vercel passes the original /api/... path', async () => {
    const server = await loadHandler({ NODE_ENV: 'production', VAULT_SECRET: 's3cret' });
    expect((await request(server).get('/api/health')).status).toBe(200);
  });

  it('explains a missing VAULT_SECRET instead of crashing', async () => {
    const server = await loadHandler({ NODE_ENV: 'production', VAULT_SECRET: '' });
    const res = await request(server).get('/api?__path=health');
    expect(res.status).toBe(500);
    expect(res.body.detail).toMatch(/VAULT_SECRET/);
  });
});
