'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { createApp } = require('../src/server');

async function withServer(app, fn) {
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    await fn(base);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

const silent = { info() {}, warn() {}, error() {} };

test('GET /health returns {"ok":true}', async () => {
  const app = createApp({
    channelSecret: 'secret',
    store: { appendText: async () => {} },
    logger: silent,
  });
  await withServer(app, async (base) => {
    const res = await fetch(`${base}/health`);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ok: true });
  });
});

test('POST /line/webhook verifies signature and saves text messages', async () => {
  const saved = [];
  const secret = 'channel-secret';
  const app = createApp({
    channelSecret: secret,
    store: { appendText: async (entry) => saved.push(entry) },
    logger: silent,
  });
  const payload = {
    events: [
      {
        type: 'message',
        timestamp: Date.UTC(2026, 11, 9, 3, 0, 0),
        source: { type: 'group', groupId: 'Cgroup123', userId: 'Uuser1' },
        message: { type: 'text', text: 'test message' },
      },
    ],
  };
  const body = JSON.stringify(payload);
  const signature = crypto.createHmac('sha256', secret).update(body).digest('base64');
  await withServer(app, async (base) => {
    const ok = await fetch(`${base}/line/webhook`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-line-signature': signature },
      body,
    });
    assert.equal(ok.status, 200);
    assert.equal(saved.length, 1);
    assert.equal(saved[0].fileName, '2026-12-09.txt');
    assert.deepEqual(saved[0].folderSegments, ['MUSE', 'line', 'Cgroup123']);

    const bad = await fetch(`${base}/line/webhook`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-line-signature': 'bad' },
      body,
    });
    assert.equal(bad.status, 401);
    assert.equal(saved.length, 1, 'invalid signature must not save');
  });
});
