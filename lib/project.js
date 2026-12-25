'use strict';
// Which folder is open in VS Code. Its window says only the name; the whole path is in the records VS Code keeps about every folder.
const fs = require('node:fs');
const path = require('node:path');
const { fileURLToPath } = require('node:url');

const APP = ' - Visual Studio Code';
const isCode = (w) => /\\code\.exe$/i.test(w.path || '');

// The title is "file - folder - Visual Studio Code". Names may have a dash of their own, so the known folders are looked for in it, from the end.
function folderOf(title, folders) {
  const end = title.lastIndexOf(APP);
  if (end < 0) return null;
  const text = ` - ${title.slice(0, end).replace(/^● /, '')}`;
  return folders.filter((f) => text.endsWith(` - ${f.name}`)).sort((a, b) => b.name.length - a.name.length || b.at - a.at)[0] || null;
}

async function known(records) {
  const all = await Promise.all((await fs.promises.readdir(records).catch(() => [])).map(async (id) => {
    try {
      const file = fileURLToPath(JSON.parse(await fs.promises.readFile(path.join(records, id, 'workspace.json'), 'utf8')).folder);
      return { name: path.basename(file), path: file, at: (await fs.promises.stat(path.join(records, id, 'state.vscdb'))).mtimeMs };
    } catch { return null; } // a folder on another computer, more folders at once, or a record not finished yet
  }));
  return all.filter(Boolean);
}

function createProject({ windows, vscode }) {
  return {
    // The folder in the window used last, null when none is open there, undefined without any window.
    async find() {
      const w = windows.open().find(isCode);
      if (!w) return undefined;
      const f = folderOf(w.title || '', await known(path.join(vscode, 'User', 'workspaceStorage')));
      return f && { name: f.name, path: f.path };
    },
  };
}

module.exports = { folderOf, createProject };
