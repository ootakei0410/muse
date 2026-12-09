'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { verifySignature, extractTextEntries, tokyoParts } = require('../src/line');

test('verifySignature accepts a valid HMAC-SHA256 signature', () => {
  const body = Buffer.from(JSON.stringify({ events: [] }));
  const secret = 'test-secret';
  const signature = crypto.createHmac('sha256', secret).update(body).digest('base64');
  assert.equal(verifySignature(body, signature, secret), true);
});

test('verifySignature rejects wrong signature, wrong secret, and missing values', () => {
  const body = Buffer.from('{}');
  assert.equal(verifySignature(body, 'invalid', 'test-secret'), false);
  assert.equal(verifySignature(body, '', 'test-secret'), false);
  assert.equal(verifySignature(body, 'abc', ''), false);
});

test('extractTextEntries builds MUSE/line/{groupId}/{date}.txt in Asia/Tokyo', () => {
  // 2026-12-09T15:30:00Z is 2026-12-10 00:30 in Tokyo.
  const payload = {
    events: [
      {
        type: 'message',
        timestamp: Date.UTC(2026, 11, 9, 15, 30, 0),
        source: { type: 'group', groupId: 'Cgroup123', userId: 'Uuser1' },
        message: { type: 'text', text: 'hello\nworld' },
      },
    ],
  };
  const entries = extractTextEntries(payload);
  assert.equal(entries.length, 1);
  assert.deepEqual(entries[0].folderSegments, ['MUSE', 'line', 'Cgroup123']);
  assert.equal(entries[0].fileName, '2026-12-10.txt');
  assert.match(entries[0].line, /^\[2026-12-10T00:30:00\+09:00\] userId=Uuser1 /);
  assert.ok(!entries[0].line.includes('\n'), 'newline in text must be escaped');
  assert.ok(entries[0].line.includes('hello\\nworld'));
});

test('extractTextEntries falls back to roomId then userId and ignores non-text', () => {
  const payload = {
    events: [
      {
        type: 'message',
        timestamp: Date.UTC(2026, 0, 1, 0, 0, 0),
        source: { type: 'room', roomId: 'Rroom1', userId: 'Uuser1' },
        message: { type: 'text', text: 'room' },
      },
      {
        type: 'message',
        timestamp: Date.UTC(2026, 0, 1, 0, 0, 0),
        source: { type: 'user', userId: 'Uuser2' },
        message: { type: 'text', text: 'direct' },
      },
      {
        type: 'message',
        timestamp: Date.UTC(2026, 0, 1, 0, 0, 0),
        source: { type: 'group', groupId: 'C1', userId: 'U1' },
        message: { type: 'sticker', stickerId: '1' },
      },
      { type: 'follow', source: { type: 'user', userId: 'U3' } },
    ],
  };
  const entries = extractTextEntries(payload);
  assert.deepEqual(
    entries.map((e) => e.folderSegments[2]),
    ['Rroom1', 'Uuser2']
  );
});

test('tokyoParts returns Tokyo date and time', () => {
  assert.deepEqual(tokyoParts(new Date(Date.UTC(2026, 11, 9, 15, 0, 0))), {
    date: '2026-12-10',
    time: '00:00:00',
  });
});
