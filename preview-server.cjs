const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, 'docs');
const files = new Map([
  ['/preview-fechamento-km.html', ['preview-fechamento-km.html', 'text/html; charset=utf-8']],
  ['/app.css', ['app.css', 'text/css; charset=utf-8']],
  ['/fechamento-km-controls.css', ['fechamento-km-controls.css', 'text/css; charset=utf-8']],
  ['/fechamento-km-core.js', ['fechamento-km-core.js', 'text/javascript; charset=utf-8']],
  ['/fechamento-km-admin.js', ['fechamento-km-admin.js', 'text/javascript; charset=utf-8']]
]);
const port = Number(process.env.FROTA_PREVIEW_PORT || 8765);

http.createServer((req, res) => {
  const pathname = new URL(req.url, 'http://127.0.0.1').pathname;
  const file = files.get(pathname);
  if (!file || !['GET', 'HEAD'].includes(req.method)) {
    res.writeHead(404, {'content-type':'text/plain; charset=utf-8'}).end('Not found');
    return;
  }
  const target = path.join(root, file[0]);
  fs.readFile(target, (error, body) => {
    if (error) { res.writeHead(500).end('Preview file unavailable'); return; }
    res.writeHead(200, {
      'content-type':file[1],
      'cache-control':'no-store',
      'x-content-type-options':'nosniff',
      'content-security-policy':"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'none'; img-src 'self' data:"
    });
    res.end(req.method === 'HEAD' ? undefined : body);
  });
}).listen(port, '127.0.0.1', () => process.stdout.write(`Frota demo listening at http://127.0.0.1:${port}/preview-fechamento-km.html\n`));
