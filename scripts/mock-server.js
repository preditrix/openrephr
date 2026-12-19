// Lightweight mock of the backend test server (rsrv) for Chrome DevTools MCP e2e loops.
// Replicates: test page, fake LLM (deterministic output, __FAIL__, __SLOW__), dev endpoints.
// Usage: node scripts/mock-server.js
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = 8083;
const TEST_PAGE_DIR = path.resolve(__dirname, '..', 'ext-test-page');

let users = {};
let nextAccessCode = 1;

function readBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks).toString()));
  });
}

function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
  res.end(JSON.stringify(data));
}

function sendSSE(res, frames, slow) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    'Connection': 'keep-alive',
    'Access-Control-Allow-Origin': '*',
  });
  let i = 0;
  function next() {
    if (i >= frames.length) return res.end();
    const frame = frames[i++];
    res.write(`data: ${JSON.stringify(frame)}\n\n`);
    if (i < frames.length && slow) setTimeout(next, 500);
    else if (i < frames.length) setImmediate(next);
    else res.end();
  }
  next();
}

function handleRephrase(req, res, body) {
  const { text, modeId, lang, adjust, retry } = JSON.parse(body);

  if (!text || text.trim().length === 0) return sendJson(res, 400, { code: 'empty_text', message: 'Text is empty.' });
  if (text.length > 5000) return sendJson(res, 413, { code: 'text_too_long', message: 'Text is too long.' });

  const tag = adjust || (retry ? 'retry' : '-');
  const result = `[${modeId || 'unknown'}|${lang || 'auto'}|${tag}] ${text}`;
  const isFail = text.includes('__FAIL__');
  const isSlow = text.includes('__SLOW__');

  if (isFail) {
    const frames = [
      { i: 0, c: result.split(' ')[0] + ' ' },
      { i: 1, err: 'Service temporarily unavailable' },
    ];
    return sendSSE(res, frames, false);
  }

  // Split into word-sized chunks
  const words = result.split(' ');
  const frames = [];
  for (let w = 0; w < words.length; w++) {
    frames.push({ i: w, c: words[w] + (w < words.length - 1 ? ' ' : '') });
  }
  frames.push({ i: words.length, done: true, pct: 0 });
  sendSSE(res, frames, isSlow);
}

const server = http.createServer(async (req, res) => {
  // CORS preflight
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Accept, X-User-Token',
    });
    return res.end();
  }

  const url = new URL(req.url, `http://localhost:${PORT}`);

  // Health
  if (url.pathname === '/_/health') return sendJson(res, 200, { status: 'ok' });

  // Test page
  if (url.pathname.startsWith('/_/dev/test-page')) {
    const file = url.pathname === '/_/dev/test-page/' || url.pathname === '/_/dev/test-page'
      ? 'index.html'
      : url.pathname.replace('/_/dev/test-page/', '');
    const filePath = path.join(TEST_PAGE_DIR, file);
    if (fs.existsSync(filePath)) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(fs.readFileSync(filePath));
    }
    return sendJson(res, 404, { error: 'not found' });
  }

  // Usage
  if (url.pathname === '/r/usage') return sendJson(res, 200, { pct: 0 });

  // Rephrase
  if (url.pathname === '/r/rephrase' && req.method === 'POST') {
    const body = await readBody(req);
    return handleRephrase(req, res, body);
  }

  // Dev login
  if (url.pathname === '/_/dev/login' && req.method === 'POST') {
    const { email, name } = JSON.parse(await readBody(req));
    const accessCode = `test-token-${nextAccessCode++}`;
    users[accessCode] = { email, name };
    return sendJson(res, 200, { accessCode, userEmail: email, userName: name });
  }

  // Dev reset
  if (url.pathname === '/_/dev/reset' && req.method === 'POST') {
    users = {};
    return sendJson(res, 200, { ok: true });
  }

  // Dev set-usage
  if (url.pathname === '/_/dev/set-usage' && req.method === 'POST') {
    return sendJson(res, 200, { ok: true });
  }

  sendJson(res, 404, { error: 'not found' });
});

server.listen(PORT, () => console.log(`Mock test server running on http://localhost:${PORT}`));
