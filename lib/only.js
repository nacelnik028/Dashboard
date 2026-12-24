"use strict";
// The panel can be left to a single device, chosen by its MAC address. The PC itself always gets in, so nobody shuts themselves out.
const fs = require("node:fs");
const net = require("node:net");
const path = require("node:path");
const { execFile } = require("node:child_process");
const { plainAddress } = require("./net.js");
const { readJson, writeJson } = require("./store.js");
const { problem, wait } = require("./util.js");

// Any usual way of writing it. Addresses of groups and the empty one belong to no device.
function cleanMac(text) {
  const hex =
    typeof text === "string" ? text.replace(/[\s:.-]/g, "").toUpperCase() : "";
  if (
    !/^[\dA-F]{12}$/.test(hex) ||
    /^0+$/.test(hex) ||
    parseInt(hex.slice(0, 2), 16) & 1
  )
    return null;
  return hex.match(/../g).join(":");
}

// The words around the addresses are in the language of Windows, the addresses are not.
function readArp(text, ip) {
  for (const line of text.split(/\r?\n/)) {
    const [address, mac] = line.trim().split(/\s+/);
    if (address === ip && cleanMac(mac)) return cleanMac(mac);
  }
  return null;
}
const ARP = path.join(
  process.env.SystemRoot || "C:\\Windows",
  "System32",
  "arp.exe",
);
const look = (ip, local) =>
  new Promise((done) => {
    execFile(
      ARP,
      ["-a", ip, "-N", local],
      { windowsHide: true, timeout: 5000 },
      (e, out) => done(e ? null : readArp(out, ip)),
    );
  });
// Windows knows the MAC address of everyone it has just talked to in the home network.
async function askWindows(ip, local) {
  if (!net.isIPv4(ip) || !net.isIPv4(local)) return null;
  return (await look(ip, local)) || (await wait(200), look(ip, local));
}

function createOnly(file, { isThisPC, macOf = askWindows, log = () => {} }) {
  const saved = readJson(file);
  // A damaged file must not open the panel to everyone. This value fits no device.
  let only =
    !fs.existsSync(file) || saved?.mac === ""
      ? ""
      : cleanMac(saved?.mac) || "poškozeno";
  // One connection belongs to one device for as long as it lasts, so Windows is asked once for each.
  const known = new WeakMap(),
    refused = new Set();
  function who(socket) {
    if (!known.has(socket))
      known.set(socket, {
        ip: plainAddress(socket),
        here: isThisPC(plainAddress(socket)),
        mac: null,
      });
    return known.get(socket);
  }
  async function mac(socket) {
    const w = who(socket);
    if (w.here) return null;
    const found = await (w.mac ??= macOf(
      w.ip,
      plainAddress({ remoteAddress: socket.localAddress }),
    ));
    if (!found) w.mac = null;
    return found;
  }
  return {
    get: () => only,
    here: (socket) => who(socket).here,
    mac,
    async allows(socket) {
      const w = who(socket);
      if (!only || w.here) return true;
      const found = await mac(socket);
      if (found === only) return true;
      const note = `${w.ip}, MAC ${found || "neznámá"}`;
      if (!refused.has(note) && refused.size < 100) {
        refused.add(note);
        log(`  Odmítnuté zařízení: ${note}`);
      }
      return false;
    },
    // An empty text lets everyone in again.
    set(text) {
      const next = String(text ?? "").trim() === "" ? "" : cleanMac(text);
      if (next === null)
        throw problem(
          400,
          "Tohle není MAC adresa. Vypadá třeba takhle: A4:83:E7:12:34:56.",
        );
      writeJson(file, { mac: next });
      refused.clear();
      return (only = next);
    },
  };
}

// What the refused device sees. It asks again by itself, so it gets in soon after it is allowed.
const refusedPage = (mac) =>
  Buffer.from(`<!DOCTYPE html><html lang="cs"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta http-equiv="refresh" content="10">
<title>Panel</title><style>body{margin:0;min-height:100vh;display:grid;place-content:center;gap:12px;padding:24px;box-sizing:border-box;background:#17151c;color:#f3f0f7;font:20px/1.5 system-ui,sans-serif;text-align:center}h1,p{margin:0}h1{font-size:30px}</style>
<h1>Tohle zařízení panel nepouští</h1><p>${mac ? `Jeho MAC adresa je <b>${mac}</b>.` : "Jeho MAC adresu se nepodařilo zjistit."}</p><p>Povolené zařízení se mění na PC v nastavení panelu.</p></html>`);

module.exports = { cleanMac, readArp, askWindows, createOnly, refusedPage };
