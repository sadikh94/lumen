const fs = require('node:fs');
const path = require('node:path');

// Only explicit release builds may distribute a native desktop client.
module.exports = function releaseOAuth(config, stage) {
  if (process.env.LUMEN_BUNDLE_DESKTOP_OAUTH !== '1') return config;
  const { installed, web } = JSON.parse(fs.readFileSync(path.join(__dirname, 'google-desktop-client.json'), 'utf8'));
  if (web || !installed || !/^\d+-[\w-]+\.apps\.googleusercontent\.com$/.test(installed.client_id)
    || typeof installed.client_secret !== 'string' || !installed.client_secret.trim()) {
    throw new Error('A Google Desktop OAuth client is required for this release');
  }
  const { client_id, client_secret } = installed;
  const file = path.join(stage, 'desktop-oauth.json');
  fs.writeFileSync(file, JSON.stringify({ installed: { client_id, client_secret } }), { flag: 'wx' });
  return config + '\nextraResources:\n  - from: ' + JSON.stringify(file) + '\n    to: desktop-oauth.json\n';
};
