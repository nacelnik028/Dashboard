'use strict';
// Signs setup.sh so that tablets accept it: raises its version and puts the signature on the last line.
// The key stays in the data folder of this PC. Without it nobody can send an update to the tablet, not even with access to GitHub.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const FILE = path.join(__dirname, 'setup.sh');
const KEY = path.join(process.env.DECK_DATA || path.join(__dirname, '..', 'data'), 'release-key.pem');
const MARK = '# podpis: ';
const EMBEDDED = /^RELEASE_KEY='(-----BEGIN PUBLIC KEY-----\n[\s\S]*?-----END PUBLIC KEY-----)'$/m;

function split(text) {
  const lines = text.trimEnd().split('\n'), last = lines.at(-1);
  return last.startsWith(MARK) ? { body: lines.slice(0, -1).join('\n') + '\n', signature: last.slice(MARK.length) } : { body: text.trimEnd() + '\n', signature: '' };
}
function isSigned(text) {
  const { body, signature } = split(text), key = EMBEDDED.exec(body)?.[1] || '';
  try { return crypto.verify('sha256', Buffer.from(body), key, Buffer.from(signature, 'base64')); } catch { return false; }
}
function sign(text, key, now = new Date()) {
  let { body } = split(text);
  const pem = crypto.createPublicKey(key).export({ type: 'spki', format: 'pem' }).trim();
  const today = Number(now.toISOString().slice(0, 10).replaceAll('-', '')) * 100 + 1, last = Number(/^RELEASE=(\d+)$/m.exec(body)[1]);
  body = body.replace(EMBEDDED, () => `RELEASE_KEY='${pem}'`).replace(/^RELEASE=\d+$/m, `RELEASE=${Math.max(today, last + 1)}`);
  return body + MARK + crypto.sign('sha256', Buffer.from(body), key).toString('base64') + '\n';
}

module.exports = { isSigned, sign, split };

if (require.main === module) {
  const text = fs.readFileSync(FILE, 'utf8'), known = EMBEDDED.exec(text)[1];
  if (isSigned(text)) { console.log('setup.sh se od posledního podpisu nezměnil.'); process.exit(); }
  if (!fs.existsSync(KEY)) {
    // A new key would be refused by every tablet that already has the old one.
    if (known.split('\n').length > 2) { console.error(`Chybí klíč ${KEY}. Obnov ho ze zálohy, s jiným klíčem by tablety novou verzi nepřijaly.`); process.exit(1); }
    fs.mkdirSync(path.dirname(KEY), { recursive: true });
    fs.writeFileSync(KEY, crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600, flag: 'wx' });
    console.log(`Vytvořil jsem klíč ${KEY}. Ulož si jeho zálohu mimo tohle PC.`);
  }
  const key = crypto.createPrivateKey(fs.readFileSync(KEY));
  if (known.split('\n').length > 2 && crypto.createPublicKey(key).export({ type: 'spki', format: 'pem' }).trim() !== known) { console.error('Klíč v datech nepatří k tomu, který mají tablety.'); process.exit(1); }
  const out = sign(text, key);
  fs.writeFileSync(FILE, out);
  console.log(`Podepsáno, verze ${/^RELEASE=(\d+)$/m.exec(out)[1]}.`);
}
