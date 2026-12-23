'use strict';
// The panel's own certificate. It encrypts the connection; the tablet recognises the PC by its key, which stays the same
// even when the certificate has to be made again for a new address.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const DAY = 86400000;

// ---------- DER, just enough of it for one kind of certificate ----------
function der(tag, ...parts) {
  const body = Buffer.concat(parts.map((p) => Buffer.from(p))), n = body.length;
  return Buffer.concat([Buffer.from(n < 128 ? [tag, n] : n < 256 ? [tag, 0x81, n] : [tag, 0x82, n >> 8, n & 255]), body]);
}
const seq = (...parts) => der(0x30, ...parts);
const text = (tag, s) => der(tag, Buffer.from(s, 'utf8'));
function oid(dotted) {
  const [a, b, ...rest] = dotted.split('.').map(Number), out = [a * 40 + b];
  for (let n of rest) {
    const bytes = [n & 127];
    while ((n >>= 7)) bytes.unshift((n & 127) | 128);
    out.push(...bytes);
  }
  return der(6, out);
}
const time = (ms) => text(0x17, new Date(ms).toISOString().replace(/^\d\d|[-:T]|\.\d+/g, ''));
const extension = (id, critical, value) => seq(oid(id), critical ? der(1, [255]) : [], der(4, value));

function makeCertificate(key, { dns, ips }, now = Date.now()) {
  const sign = seq(oid('1.2.840.10045.4.3.2')); // ecdsa-with-SHA256
  const name = seq(der(0x31, seq(oid('2.5.4.3'), text(0x0C, 'Panel pro tablet'))));
  const serial = crypto.randomBytes(16);
  serial[0] = (serial[0] & 0x7F) | 1;
  const body = seq(
    der(0xA0, der(2, [2])), der(2, serial), sign, name,
    seq(time(now - DAY), time(now + 3650 * DAY)), name,
    crypto.createPublicKey(key).export({ type: 'spki', format: 'der' }),
    der(0xA3, seq(
      extension('2.5.29.19', true, seq()),                                   // not an authority: it cannot vouch for other sites
      extension('2.5.29.15', true, der(3, [7, 0x80])),
      extension('2.5.29.37', false, seq(oid('1.3.6.1.5.5.7.3.1'))),
      extension('2.5.29.17', false, seq(...dns.map((d) => text(0x82, d)), ...ips.map((i) => der(0x87, i.split('.').map(Number))))),
    )),
  );
  const raw = seq(body, sign, der(3, [0], crypto.sign('sha256', body, key)));
  return `-----BEGIN CERTIFICATE-----\n${raw.toString('base64').match(/.{1,64}/g).join('\n')}\n-----END CERTIFICATE-----\n`;
}

function namesIn(cert) {
  const all = (cert.subjectAltName || '').split(', ');
  const of = (kind) => all.filter((n) => n.startsWith(kind)).map((n) => n.slice(kind.length));
  return { dns: of('DNS:'), ips: of('IP Address:') };
}

// ---------- The certificate in the data folder ----------
function createIdentity(dir, names) {
  const keyFile = path.join(dir, 'tls-key.pem'), certFile = path.join(dir, 'tls-cert.pem');
  let key, cert;
  // Tablets know the PC by this key, so a new one is made only when there is none, not when the old one just cannot be read now.
  const stored = fs.existsSync(keyFile) ? fs.readFileSync(keyFile) : '';
  try { key = crypto.createPrivateKey(stored); } catch {
    key = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey;
    fs.writeFileSync(keyFile, key.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
  }
  const pin = crypto.createHash('sha256').update(crypto.createPublicKey(key).export({ type: 'spki', format: 'der' })).digest();
  try { cert = fs.readFileSync(certFile, 'utf8'); } catch { cert = ''; }

  // Returns true when a new certificate had to be made: the PC has an address it did not have, or the old one is about to end.
  function refresh() {
    const want = names();
    let old = { dns: [], ips: [] };
    try {
      const x = new crypto.X509Certificate(cert);
      if (x.checkPrivateKey(key)) {
        old = namesIn(x);
        if (Date.parse(x.validTo) - Date.now() > 30 * DAY && want.dns.every((d) => old.dns.includes(d)) && want.ips.every((i) => old.ips.includes(i))) return false;
      }
    } catch { /* none yet, or a broken one */ }
    const join = (a, b) => [...new Set([...a, ...b])].slice(0, 20);
    cert = makeCertificate(key, { dns: join(want.dns, old.dns), ips: join(want.ips, old.ips) });
    fs.writeFileSync(certFile, cert);
    return true;
  }
  refresh();

  return {
    refresh,
    options: () => ({ key: key.export({ type: 'pkcs8', format: 'pem' }), cert, minVersion: 'TLSv1.2' }),
    der: () => new crypto.X509Certificate(cert).raw,
    pin: pin.toString('base64'),
    // For comparing by eye: the PC window shows it and the tablet asks about it.
    code: pin.toString('hex').slice(0, 16).toUpperCase().match(/.{4}/g).join(' '),
  };
}

module.exports = { createIdentity, makeCertificate };
