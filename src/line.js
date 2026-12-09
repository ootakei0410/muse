'use strict';

const crypto = require('node:crypto');

function verifySignature(rawBody, signature, channelSecret) {
  if (!channelSecret || !signature || !Buffer.isBuffer(rawBody)) return false;
  const expected = crypto
    .createHmac('sha256', channelSecret)
    .update(rawBody)
    .digest('base64');
  const a = Buffer.from(expected);
  const b = Buffer.from(String(signature));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function tokyoParts(date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tokyo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const get = (type) => parts.find((p) => p.type === type).value;
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    time: `${get('hour')}:${get('minute')}:${get('second')}`,
  };
}

function sourceIdOf(source = {}) {
  return source.groupId || source.roomId || source.userId || 'unknown';
}

function sanitizeSegment(value) {
  return String(value).replace(/[^A-Za-z0-9_-]/g, '_');
}

// Returns entries for text message events from group, room, and 1:1 sources.
// Folder segment is groupId, else roomId, else userId.
function extractTextEntries(payload) {
  const events = Array.isArray(payload && payload.events) ? payload.events : [];
  const entries = [];
  for (const event of events) {
    if (!event || event.type !== 'message') continue;
    if (!event.message || event.message.type !== 'text') continue;
    const source = event.source || {};
    const when = new Date(event.timestamp || Date.now());
    const { date, time } = tokyoParts(when);
    const sourceId = sanitizeSegment(sourceIdOf(source));
    const userId = source.userId || 'unknown';
    // JSON.stringify escapes newlines so one message always stays one log line.
    const line = `[${date}T${time}+09:00] userId=${userId} source=${source.type || 'unknown'}:${sourceId} text=${JSON.stringify(event.message.text || '')}`;
    entries.push({
      folderSegments: ['MUSE', 'line', sourceId],
      fileName: `${date}.txt`,
      line,
    });
  }
  return entries;
}

module.exports = { verifySignature, extractTextEntries, tokyoParts, sourceIdOf };
