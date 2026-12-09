'use strict';

const fs = require('node:fs');
const path = require('node:path');

// Minimal .env loader (KEY=VALUE lines). Existing environment wins.
function loadEnv(envPath = path.join(process.cwd(), '.env')) {
  let text;
  try {
    text = fs.readFileSync(envPath, 'utf8');
  } catch {
    return;
  }
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (key && process.env[key] === undefined) process.env[key] = value;
  }
}

function configFromEnv(env = process.env) {
  return {
    port: Number(env.PORT || 3000),
    channelSecret: env.LINE_CHANNEL_SECRET || '',
    channelAccessToken: env.LINE_CHANNEL_ACCESS_TOKEN || '',
    serviceAccountPath: env.GOOGLE_SERVICE_ACCOUNT_PATH || './service-account.json',
    serviceAccountJson: env.GOOGLE_SERVICE_ACCOUNT_JSON || '',
    driveRootFolderId: env.DRIVE_ROOT_FOLDER_ID || '1wtBpakq3XhRHAkNxi2glaJ6W7N7WBIbh',
  };
}

module.exports = { loadEnv, configFromEnv };
