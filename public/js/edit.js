// Windows on the tablet that edit a button and a page.
import { $ } from './dom.js';
import { S, emit, studio, tellEditor } from './state.js';
import { fail, leave, sure, toast } from './ui.js';
import { changeConfig, findButton, findPage, newId, putButton, removeButton, removePage } from './changes.js';
import { formState, readForm, showType, startForm } from './keyform.js';

// The way back stands in the message for a while.
function removed(text, back) {
  emit('config');
  if (back) toast(text, () => back().then(() => emit('config')).catch(fail));
}

// ---------- Button ----------
let current = null, untouched = '', saving = false;
export function editButton(id) {
  if (studio) return tellEditor({ pick: 'button', page: S.page, id });
  const b = id && findButton(id);
  current = { id: b ? id : null, page: S.config.pages[S.page].id, was: JSON.stringify(b || null) };
  startForm(b);
  $('editTitle').textContent = b ? 'Upravit tlačítko' : 'Nové tlačítko';
  $('editError').textContent = '';
  $('remove').hidden = !b;
  $('editor').showModal();
  showType();
  untouched = formState();
}
$('cancel').onclick = () => $('editor').close();
leave.editor = () => { if (formState() === untouched) $('editor').close(); else $('editForm').requestSubmit(); };
$('editForm').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  // A second tap on a slow network would add a new button twice.
  if (saving) return;
  saving = true;
  const { id, page, was } = current;
  try {
    const b = readForm();
    for (let mine = false, done = false; !done;) {
      let other = false;
      await changeConfig((c) => {
        other = !!id && !mine && JSON.stringify(findButton(id, c) || null) !== was;
        return other ? false : putButton(c, b, page);
      });
      done = !other;
      if (other && !(mine = await sure('Tlačítko se mezitím změnilo', 'Někdo ho upravil nebo smazal na jiném zařízení. Uložit místo toho tvoje úpravy?', 'Uložit moje'))) return;
    }
    $('editor').close();
    emit('config');
  } catch (e) { $('editError').textContent = e.message; } finally { saving = false; }
});
$('remove').onclick = async () => {
  const { id } = current, name = findButton(id)?.label || '';
  if (!(await sure(`Smazat tlačítko ${name}?`, 'Chvíli po smazání ho ještě můžeš vrátit.', 'Smazat'))) return;
  try { const back = await removeButton(id); $('editor').close(); removed(`Tlačítko ${name} je smazané.`, back); } catch (e) { $('editError').textContent = e.message; }
};

// ---------- Page ----------
let currentPage = null;
export function editPage(id) {
  const p = id && findPage(id);
  if (studio) return tellEditor({ pick: 'page', page: S.config.pages.indexOf(p) });
  currentPage = p ? { id, name: p.name } : { id: null, name: '' };
  $('pageTitle').textContent = p ? 'Upravit stránku' : 'Nová stránka';
  $('pName').value = currentPage.name;
  $('pageRemove').hidden = !p || S.config.pages.length < 2;
  $('pageError').textContent = '';
  $('pageEditor').showModal();
}
$('pageCancel').onclick = () => $('pageEditor').close();
leave.pageEditor = () => { if ($('pName').value.trim() === currentPage.name) $('pageEditor').close(); else $('pageForm').requestSubmit(); };
$('pageForm').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  if (saving) return;
  saving = true;
  const name = $('pName').value.trim(), id = currentPage.id || newId();
  try {
    if (!name) throw new Error('Stránka potřebuje název.');
    await changeConfig((c) => {
      const p = findPage(id, c);
      if (p) p.name = name;
      else if (currentPage.id) throw new Error('Tuhle stránku mezitím někdo smazal na jiném zařízení.');
      else c.pages.push({ id, name, buttons: [] });
    });
    S.page = S.config.pages.findIndex((p) => p.id === id);
    $('pageEditor').close();
    emit('config');
  } catch (e) { $('pageError').textContent = e.message; } finally { saving = false; }
});
$('pageRemove').onclick = async () => {
  const { id, name } = currentPage;
  if (!(await sure(`Smazat stránku ${name}?`, 'Zmizí i její tlačítka. Chvíli po smazání ji ještě můžeš vrátit.', 'Smazat'))) return;
  try { const back = await removePage(id); $('pageEditor').close(); removed(`Stránka ${name} je smazaná.`, back); } catch (e) { $('pageError').textContent = e.message; }
};
