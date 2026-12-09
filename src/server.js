'use strict';

const express = require('express');
const { verifySignature, extractTextEntries } = require('./line');
const { DriveStore } = require('./driveStore');
const { loadEnv, configFromEnv } = require('./config');

function createApp({ channelSecret, store, logger = console } = {}) {
  const app = express();
  const queue = [];
  let seq = 0;
  app.disable('x-powered-by');

  app.get('/health', (req, res) => {
    res.json({ ok: true });
  });

  // Raw body is required: the LINE signature is computed over the exact bytes.
  app.post('/line/webhook', express.raw({ type: '*/*', limit: '1mb' }), async (req, res) => {
    const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    if (!verifySignature(rawBody, req.get('x-line-signature'), channelSecret)) {
      logger.warn('POST /line/webhook 401 invalid signature');
      return res.status(401).json({ ok: false });
    }
    let payload;
    try {
      payload = JSON.parse(rawBody.toString('utf8') || '{}');
    } catch {
      return res.status(400).json({ ok: false });
    }
    try {
      const entries = extractTextEntries(payload);
      for (const entry of entries) {
        if (store) await store.appendText(entry);
        else queue.push({ id: ++seq, ...entry });
      }
      logger.info(`POST /line/webhook 200 saved=${entries.length}`);
      return res.json({ ok: true });
    } catch (err) {
      // Never log secrets; the error message from Drive is enough.
      logger.error(`POST /line/webhook 500 ${err && err.message ? err.message : 'error'}`);
      return res.status(500).json({ ok: false });
    }
  });

  const authQueue = (req, res, next) => {
    if (!channelSecret || req.get('authorization') !== `Bearer ${channelSecret}`) {
      return res.status(401).json({ ok: false });
    }
    return next();
  };
  app.get('/queue', authQueue, (req, res) => res.json({ ok: true, entries: queue }));
  app.post('/queue/ack', authQueue, express.json(), (req, res) => {
    const ids = new Set((req.body && req.body.ids) || []);
    for (let i = queue.length - 1; i >= 0; i--) if (ids.has(queue[i].id)) queue.splice(i, 1);
    return res.json({ ok: true, remaining: queue.length });
  });

  return app;
}

if (require.main === module) {
  loadEnv();
  const config = configFromEnv();
  const fs = require('node:fs');
  const secretPath = (() => { try { const f = fs.readdirSync('/etc/secrets').find((n) => n.endsWith('.json')); return f ? `/etc/secrets/${f}` : ''; } catch { return ''; } })();
  const store = config.serviceAccountJson || secretPath
    ? new DriveStore({
        serviceAccountPath: secretPath || config.serviceAccountPath,
        serviceAccountJson: config.serviceAccountJson,
        rootFolderId: config.driveRootFolderId,
      })
    : null;
  const app = createApp({ channelSecret: config.channelSecret, store });
  app.listen(config.port, () => {
    console.info(`listening on port ${config.port}`);
    if (!config.channelSecret) {
      console.warn('LINE_CHANNEL_SECRET is not set; webhook requests will be rejected with 401');
    }
  });
}

module.exports = { createApp };
