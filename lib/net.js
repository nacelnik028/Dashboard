'use strict';
// Who is asking and on which addresses this PC can be reached.
const os = require('node:os');

const plainAddress = (socket) => (socket.remoteAddress || '').replace(/^::ffff:/, '');
const isLoopback = (a) => a === '::1' || a.startsWith('127.');

function isLocalNetwork(address) {
  const a = (address || '').replace(/^::ffff:/, '');
  return a === '::1' || /^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a) || /^(fe80|f[cd])/i.test(a);
}

function addresses() {
  return Object.entries(os.networkInterfaces())
    .filter(([name]) => !/vethernet|virtualbox|vmware|loopback|wsl/i.test(name))
    .flatMap(([, list]) => list).filter((i) => i.family === 'IPv4' && !i.internal && isLocalNetwork(i.address) && !i.address.startsWith('169.254.'))
    .map((i) => i.address);
}

module.exports = { plainAddress, isLoopback, isLocalNetwork, addresses };
