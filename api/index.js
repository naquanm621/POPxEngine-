// Vercel serverless entry. vercel.json rewrites every /api/* request here
// as /api?__path=<rest>, and we hand it to the same Express app index.js runs.
import { createAppFromEnv } from '../server-setup.js';

let app;
let startupError;
try {
  ({ app } = createAppFromEnv());
} catch (err) {
  startupError = err;
  console.error('API failed to start:', err);
}

export default function handler(req, res) {
  if (startupError) {
    res.statusCode = 500;
    res.setHeader('content-type', 'application/json');
    return res.end(JSON.stringify({ error: 'API failed to start', detail: startupError.message }));
  }

  // Restore the original path, e.g. /api?__path=permits/nyc/discover&borough=M
  // becomes /api/permits/nyc/discover?borough=M, so Express routes it.
  const url = new URL(req.url, 'http://localhost');
  const path = url.searchParams.get('__path');
  if (path !== null) {
    url.searchParams.delete('__path');
    const query = url.searchParams.toString();
    req.url = `/api/${path}${query ? `?${query}` : ''}`;
  }
  return app(req, res);
}
