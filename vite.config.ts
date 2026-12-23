import { defineConfig, type Plugin } from 'vite';
import fs from 'node:fs';
import path from 'node:path';

// Dev-only: POST a PNG data URL to /__shot?name=foo to save media/shots/foo.png (used to capture screenshots).
const shots = (): Plugin => ({
  name: 'slopworld-shots',
  apply: 'serve',
  configureServer(server) {
    server.middlewares.use('/__shot', (req, res) => {
      const name = new URL(req.url ?? '', 'http://x').searchParams.get('name')?.replace(/[^a-z0-9-]/gi, '') || 'shot';
      let body = '';
      req.on('data', c => (body += c));
      req.on('end', () => {
        const dir = path.resolve('media/shots');
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, `${name}.png`), Buffer.from(body.replace(/^data:image\/png;base64,/, ''), 'base64'));
        res.end('ok');
      });
    });
  },
});

export default defineConfig({ base: './', plugins: [shots()] });
