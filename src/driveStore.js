'use strict';

const FOLDER_MIME = 'application/vnd.google-apps.folder';

function escapeQueryValue(value) {
  return String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

class DriveStore {
  constructor({ serviceAccountPath, serviceAccountJson = '', rootFolderId = '', driveClient = null } = {}) {
    this.serviceAccountPath = serviceAccountPath;
    this.serviceAccountJson = serviceAccountJson;
    this.rootFolderId = rootFolderId;
    this.drive = driveClient;
  }

  async client() {
    if (this.drive) return this.drive;
    // Required lazily so tests and /health work without credentials.
    const { google } = require('googleapis');
    const auth = new google.auth.GoogleAuth({
      ...(this.serviceAccountJson ? { credentials: JSON.parse(this.serviceAccountJson) } : { keyFile: this.serviceAccountPath }),
      scopes: ['https://www.googleapis.com/auth/drive'],
    });
    this.drive = google.drive({ version: 'v3', auth });
    return this.drive;
  }

  async findChild(parentId, name, mimeType) {
    const drive = await this.client();
    const q = [
      `'${escapeQueryValue(parentId)}' in parents`,
      `name = '${escapeQueryValue(name)}'`,
      'trashed = false',
      mimeType ? `mimeType = '${mimeType}'` : null,
    ]
      .filter(Boolean)
      .join(' and ');
    const res = await drive.files.list({
      q,
      fields: 'files(id,name,mimeType)',
      pageSize: 10,
      supportsAllDrives: true,
      includeItemsFromAllDrives: true,
    });
    const files = (res.data && res.data.files) || [];
    return files[0] || null;
  }

  async ensureFolder(parentId, name) {
    const existing = await this.findChild(parentId, name, FOLDER_MIME);
    if (existing) return existing.id;
    const drive = await this.client();
    const res = await drive.files.create({
      requestBody: { name, mimeType: FOLDER_MIME, parents: [parentId] },
      fields: 'id',
      supportsAllDrives: true,
    });
    return res.data.id;
  }

  async appendText({ folderSegments, fileName, line }) {
    const drive = await this.client();
    let parentId = this.rootFolderId || 'root';
    for (const segment of folderSegments) {
      parentId = await this.ensureFolder(parentId, segment);
    }
    const existing = await this.findChild(parentId, fileName, 'text/plain');
    if (!existing) {
      await drive.files.create({
        requestBody: { name: fileName, mimeType: 'text/plain', parents: [parentId] },
        media: { mimeType: 'text/plain', body: `${line}\n` },
        fields: 'id',
        supportsAllDrives: true,
      });
      return;
    }
    const download = await drive.files.get(
      { fileId: existing.id, alt: 'media', supportsAllDrives: true },
      { responseType: 'text' }
    );
    const current = typeof download.data === 'string' ? download.data : '';
    const separator = current && !current.endsWith('\n') ? '\n' : '';
    await drive.files.update({
      fileId: existing.id,
      media: { mimeType: 'text/plain', body: `${current}${separator}${line}\n` },
      supportsAllDrives: true,
    });
  }
}

module.exports = { DriveStore };
