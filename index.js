import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import express from 'express';
import { createAppFromEnv } from './server-setup.js';

let app, store;
try {
  ({ app, store } = createAppFromEnv());
} catch (err) {
  console.error(err.message);
  process.exit(1);
}

// Serve the built frontend (npm run build) from the same server.
const webDist = path.join(path.dirname(fileURLToPath(import.meta.url)), 'web', 'dist');
if (fs.existsSync(webDist)) {
  app.use(express.static(webDist));
  app.get('/{*path}', (req, res) => res.sendFile(path.join(webDist, 'index.html')));
}

const port = Number(process.env.PORT) || 3001;
app.listen(port, () => console.log(`PopEngine API on http://localhost:${port} (store: ${store.kind})`));
