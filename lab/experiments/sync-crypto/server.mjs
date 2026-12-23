/** One Node process, two routes. /key checks an API key with PBKDF2, 100,000 rounds; /ping does no work at all. */
import { pbkdf2, pbkdf2Sync } from 'node:crypto';
import http from 'node:http';
const before = process.argv[2] === 'before';
http.createServer((req, res) => {
  if (req.url === '/ping') return res.end('ok');
  if (before) { pbkdf2Sync('key', 'salt', 100_000, 64, 'sha256'); res.end('ok'); } // what the rule finds
  else pbkdf2('key', 'salt', 100_000, 64, 'sha256', () => res.end('ok'));          // the fix
}).listen(0, '127.0.0.1', function () { process.send(this.address().port); });
