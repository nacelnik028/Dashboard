'use strict';
const crypto = require('node:crypto');

const hash = (data) => crypto.createHash('sha256').update(data).digest('hex');
const uid = () => crypto.randomBytes(5).toString('hex');
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

// Asks again and again until the answer is something, or the time is up.
async function until(ms, test) {
  for (const end = Date.now() + ms; ;) {
    const found = await test();
    if (found || Date.now() > end) return found;
    await wait(150);
  }
}

// An error with its own HTTP status and, when needed, more data for the panel.
const problem = (status, message, more) => Object.assign(new Error(message), { status, more });

module.exports = { hash, uid, wait, clamp, until, problem };
