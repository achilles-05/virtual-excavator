// Small web server for local use: npm start, then open http://localhost:8080
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.st': 'text/plain', '.md': 'text/markdown', '.xml': 'application/xml' };

// extra(req, res) may answer a request itself and return true. The OPC UA bridge uses that.
export function serve(port, extra) {
  const server = http.createServer(async (req, res) => {
    try {
      if (extra && (await extra(req, res))) return;
      const name = decodeURIComponent(new URL(req.url, 'http://x').pathname), file = path.resolve(ROOT, `.${name.endsWith('/') ? `${name}index.html` : name}`), rel = path.relative(ROOT, file);
      if (rel.startsWith('..') || rel.split(path.sep).some((p) => p.startsWith('.') || p === 'node_modules')) { res.writeHead(403).end(); return; }
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': `${TYPE[path.extname(file)] || 'application/octet-stream'}; charset=utf-8`, 'cache-control': 'no-store' }).end(body);
    } catch { res.writeHead(404).end('not found'); }
  });
  return new Promise((ok, bad) => { server.on('error', bad); server.listen(port, '127.0.0.1', () => ok(server)); });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 8080);
  await serve(port); console.log(`Virtual Excavator: http://localhost:${port}`);
}
