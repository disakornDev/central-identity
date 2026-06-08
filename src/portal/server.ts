import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { env } from '../shared/env.js';

const app = new Hono();
const htmlPath = join(import.meta.dirname, 'index.html');

app.get('/', async (c) => c.html(await readFile(htmlPath, 'utf8')));

serve({ fetch: app.fetch, port: env.PORTAL_PORT }, (info) => {
  console.log(`[portal] http://localhost:${info.port}`);
});
