'use strict';

const express = require('express');
const { verifySignature, extractTextEntries } = require('./line');
const { DriveStore } = require('./driveStore');
const { loadEnv, configFromEnv } = require('./config');

function createApp({ channelSecret, store, logger = console } = {}) {
  const app = express();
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
        await store.appendText(entry);
      }
      logger.info(`POST /line/webhook 200 saved=${entries.length}`);
      return res.json({ ok: true });
    } catch (err) {
      // Never log secrets; the error message from Drive is enough.
      logger.error(`POST /line/webhook 500 ${err && err.message ? err.message : 'error'}`);
      return res.status(500).json({ ok: false });
    }
  });

  return app;
}

if (require.main === module) {
  loadEnv();
  const config = configFromEnv();
  const store = new DriveStore({
    serviceAccountPath: config.serviceAccountPath,
    serviceAccountJson: config.serviceAccountJson,
    rootFolderId: config.driveRootFolderId,
  });
  const app = createApp({ channelSecret: config.channelSecret, store });
  app.listen(config.port, () => {
    console.info(`listening on port ${config.port}`);
    if (!config.channelSecret) {
      console.warn('LINE_CHANNEL_SECRET is not set; webhook requests will be rejected with 401');
    }
  });
}

module.exports = { createApp };
