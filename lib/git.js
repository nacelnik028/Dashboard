'use strict';
// The state of git in one folder. It only reads: nothing is written and nothing from the folder is run.
const { execFile } = require('node:child_process');

const MOST = 100; // files sent to the panel from one list
const KINDS = { A: 'new', C: 'new', D: 'gone', R: 'moved' };
const kind = (x) => KINDS[x] || 'edit';

// Locks would get in the way of VS Code, and the monitor is a program named in the settings of the project.
// The folder goes in as an argument: Windows would look for git.exe in a working folder first.
const run = (program, folder, ...args) => new Promise((resolve, reject) => {
  execFile(program, ['--no-optional-locks', '-c', 'core.fsmonitor=false', '-c', 'log.showSignature=false', '-C', folder, ...args],
    { windowsHide: true, timeout: 8000, maxBuffer: 5e7, env: { ...process.env, LC_ALL: 'C', GIT_TERMINAL_PROMPT: '0' } },
    (e, out, said) => (e ? reject(Object.assign(e, { said })) : resolve(out)));
});

// Porcelain v2: the path is the last thing on a line, after a set number of words.
function parseStatus(text) {
  const s = { branch: null, upstream: false, ahead: 0, behind: 0 }, staged = [], changed = [], parts = text.split('\0');
  for (let i = 0; i < parts.length; i++) {
    const line = parts[i], after = (n) => line.split(' ').slice(n).join(' '), how = line[0];
    if (line.startsWith('# branch.head ')) { const name = after(2); s.branch = name === '(detached)' ? null : name; }
    else if (line.startsWith('# branch.ab ')) { const [, ahead, behind] = /\+(\d+) -(\d+)/.exec(line); Object.assign(s, { upstream: true, ahead: Number(ahead), behind: Number(behind) }); }
    else if (how === '?') changed.push({ path: after(1), kind: 'new' });
    else if (how === 'u') changed.unshift({ path: after(10), kind: 'clash' });
    else if (how === '1' || how === '2') {
      const file = after(how === '1' ? 8 : 9);
      if (line[2] !== '.') staged.push({ path: file, kind: kind(line[2]) });
      if (line[3] !== '.') changed.push({ path: file, kind: kind(line[3]) });
      if (how === '2') i++; // the old name follows
    }
  }
  const list = (files) => ({ n: files.length, files: files.slice(0, MOST) });
  return { ...s, staged: list(staged), changed: list(changed) };
}

async function readGit(folder, program = 'git') {
  try {
    const [status, remotes, last] = await Promise.all([
      run(program, folder, 'status', '--porcelain=v2', '--branch', '--untracked-files=normal', '-z'),
      run(program, folder, 'remote'),
      run(program, folder, 'log', '-1', '--format=%ct %s').catch(() => ''), // no commit yet
    ]);
    const [, at, text] = /^(\d+) (.*)/.exec(last) || [];
    return { state: 'git', remote: !!remotes.trim(), ...parseStatus(status), last: at ? { text, age: Math.max(0, Math.round(Date.now() / 1000 - at)) } : null };
  } catch (e) {
    if (/not a git repository/.test(e.said)) return { state: 'none' };
    return { state: 'failed', why: e.code === 'ENOENT' ? 'Git na PC není nainstalovaný.' : /dubious ownership/.test(e.said) ? 'Složka patří jinému účtu, git jí proto nevěří.' : 'Stav gitu se nepodařilo přečíst.' };
  }
}

function createGit({ project }) {
  let busy = null;
  async function look() {
    const p = await project.find();
    if (!p) return { state: p === null ? 'nofolder' : 'closed' };
    return { ...await readGit(p.path), name: p.name };
  }
  // More tablets at once share one reading.
  return { look: () => (busy ??= look().finally(() => { busy = null; })) };
}

module.exports = { readGit, createGit };
