// Functions of the PC that more parts of the panel start.
import { emit } from './state.js';
import { api, fail, sure } from './ui.js';

export const RISKY = {
  sleep: ['Uspat PC?', 'Panel pak ukáže jen hodiny, dokud PC zase neprobudíš.', 'Uspat'],
  restart: ['Restartovat PC?', 'Ulož si rozdělanou práci.', 'Restartovat'],
  shutdown: ['Vypnout PC?', 'Ulož si rozdělanou práci.', 'Vypnout'],
};

export async function act(action) {
  if (RISKY[action] && !(await sure(...RISKY[action]))) return;
  try { await api('POST', '/api/action', { action }); emit('refresh'); } catch (e) { fail(e); }
}
