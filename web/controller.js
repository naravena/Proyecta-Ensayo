import { state } from './state.js';
import { invoke, hasTauri } from './commands.js';
import { loading, message } from './components.js';
import { shell } from './shell.js';
import { notify, showActivity, applyTheme, showDialog, closeDialog, confirmDelete } from './feedback.js';
import { navigate, openReader, goBack, installNavigation } from './navigation.js';
import { cloudHint, songById, songList, screenMarkup, readerMarkup, songEditorMarkup, setlistEditorMarkup } from './screens.js';
const root = document.querySelector('#app');
const modal = document.querySelector('#modal');

async function refreshCloudStatus() { state.cloudStatus = await invoke('get_cloud_status'); }

async function syncCloud(push=false,quiet=false) {
  if(state.syncing || state.busy || !state.cloudStatus.configured || modal.open || (quiet && !push && document.activeElement?.matches('input,textarea,select'))) return;
  state.syncing=true;
  showActivity('Sincronizando…');
  try {
    const result=await invoke('sync_cloud',{push}); state.library=result.library; state.cloudStatus=result.status;
    if(!modal.open && !state.reader && !document.activeElement?.matches('input,textarea,select')) render();
    if(!quiet) notify(state.cloudStatus.conflicts.length ? 'Hay cambios de otros dispositivos que debes revisar en Conectar.' : `${result.sent} cambios enviados; cancionero actualizado.`);
    if(result.sent>0 && state.cloudStatus.pending>0 && state.cloudStatus.writeEnabled) setTimeout(()=>syncCloud(true,true),500);
  } catch(error) { if(!quiet || push) notify(String(error)); }
  finally { state.syncing=false; showActivity();try { await refreshCloudStatus(); } catch {} if(state.tab==='connect' && !modal.open && !state.reader && !document.activeElement?.matches('input,textarea,select'))render(); }
}

function setlistEditor(setlist = null) {
  state.editingSetlist = setlist ? structuredClone(setlist) : { id: crypto.randomUUID(), name: '', date: '', entries: [] };
  drawSetlistEditor();
}

function captureSetlist() { const form = document.querySelector('#setlist-form'); if (form && state.editingSetlist) { state.editingSetlist.name = form.elements.name.value; state.editingSetlist.date = form.elements.date.value; } }

const songWrites = new Set(['save_mobile_song', 'delete_mobile_song', 'download_mobile_songbook']);
async function mutate(command, args) {
  if (state.busy) return null;
  state.busy = true;
  showActivity('Procesando cambios…');
  try {
    const result = await invoke(command, args);
    state.library = result.library || result;
    await refreshCloudStatus();
    if (state.cloudStatus.configured && state.cloudStatus.writeEnabled && songWrites.has(command)) {
      setTimeout(() => syncCloud(true, true), 300);
    }
    return result;
  } finally { state.busy = false; showActivity(); }
}

async function importFile() {
  const input = document.createElement('input'); input.type = 'file'; input.accept = '.json,.cho,.pro,.chordpro,.chord,.crd,text/plain,application/json';
  input.addEventListener('change', async () => { const file = input.files[0]; if (!file) return; if (file.size > 16*1024*1024) { notify('El archivo supera el límite de 16 MB'); return; } try { const result = await mutate('import_mobile_songs', { content: await file.text(), filename: file.name }); if (result) { render(); notify(`${result.summary.imported} canciones añadidas; ${result.summary.skipped} duplicadas conservadas.`); } } catch (error) { notify(String(error)); } });
  input.click();
}
async function exportSongs() {
  if (!state.library.songs.length) { notify('Todavía no tienes canciones para exportar.'); return; }
  const content = await invoke('export_mobile_library');
  const path = await invoke('plugin:dialog|save', { options: { defaultPath: 'cancionero-proyecta.json', filters: [{ name: 'Cancionero JSON', extensions: ['json'] }] } });
  if (path) { await invoke('plugin:fs|write_text_file', new TextEncoder().encode(content), { headers: { path: encodeURIComponent(path), options: '{}' } }); notify('Canciones exportadas. Incluyen tus notas.'); }
}
const actions = {
  theme() { state.dark = !state.dark; localStorage.setItem('ensayo-dark', state.dark); render(); },
  async 'cloud-sync'() { await syncCloud(true); },
  async 'cloud-pull'() { await syncCloud(false); },
  async 'cloud-disconnect'() { const result=await invoke('disconnect_cloud');state.library=result.library;state.cloudStatus=result.status;render();notify('Desconectado. Las canciones se conservan en este dispositivo.'); },
  'new-song': () => songEditor(), 'edit-song': () => songEditor(songById(state.reader.id)),
  close: closeDialog,
  back() { goBack(render); },
  'transpose-down'() { state.reader.semitones = Math.max(-12, state.reader.semitones - 1); renderReader(); },
  'transpose-up'() { state.reader.semitones = Math.min(12, state.reader.semitones + 1); renderReader(); },
  'reset-key'() { state.reader.semitones = 0; renderReader(); },
  chords() { state.showChords = !state.showChords; renderReader(); },
  'font-down'() { state.fontSize = Math.max(16,state.fontSize-2); localStorage.setItem('ensayo-font',state.fontSize); applyTheme(); },
  'font-up'() { state.fontSize = Math.min(34,state.fontSize+2); localStorage.setItem('ensayo-font',state.fontSize); applyTheme(); },
  import: importFile, export: exportSongs,
  async demo() { const result = await mutate('import_mobile_songs',{filename:'ejemplo.cho',content:'{title: Una luz en el camino}\n{artist: Ejemplo de Proyecta}\n{key: C}\n{tempo: 84}\n{time: 4/4}\n{start_of_verse: Verso 1}\n[C]Una luz en el [Am]camino,\n[F]una voz para [G]seguir.\n{end_of_verse}\n\n{start_of_chorus}\n[F]Hoy volvemos a can[C]tar,\n[Am]juntos al cami[G]nar.\n{end_of_chorus}'}); if (result) { render(); notify('Canción de ejemplo añadida.'); } },
  'delete-song'() { confirmDelete('Eliminar canción', state.cloudStatus.configured && state.cloudStatus.writeEnabled ? 'Se eliminará del cancionero compartido al sincronizar. Si otro dispositivo la ha cambiado, tendrás que resolver el conflicto.' : 'Se quitará de este móvil y de sus repertorios.', 'confirm-delete-song'); },
  async 'confirm-delete-song'() { if (await mutate('delete_mobile_song',{id:state.reader.id})) { closeDialog(); state.reader=null; render(); notify(state.cloudStatus.configured && state.cloudStatus.writeEnabled ? 'Eliminación guardada; pendiente de sincronización.' : 'Canción eliminada del móvil.'); } },
  'new-setlist': () => setlistEditor(),
  'delete-setlist'() { captureSetlist(); confirmDelete('Eliminar repertorio','Las canciones seguirán en tu cancionero.','confirm-delete-setlist'); },
  async 'confirm-delete-setlist'() { if (await mutate('delete_mobile_setlist',{id:state.editingSetlist.id})) { closeDialog(); render(); notify('Repertorio eliminado.'); } },
  async 'save-key'() { const setlist = structuredClone(state.library.setlists.find(item=>item.id===state.reader.setlistId)); const entry=setlist?.entries.find(item=>item.id===state.reader.entryId); if (!entry) return; entry.semitones=state.reader.semitones; if (await mutate('save_mobile_setlist',{setlist})) notify('Tono guardado solo en este repertorio.'); },
  'previous-song': () => moveSong(-1), 'next-song': () => moveSong(1),
  async download() { const url=document.querySelector('#lan-url').value; notify('Conectando con Proyecta…'); const result=await mutate('download_mobile_songbook',{url}); if (result) { state.tab='library'; render(); notify(`${result.summary.imported} canciones descargadas; ${result.summary.skipped} ya estaban en tu cancionero.`); } },
};
function moveSong(delta) { const setlist=state.library.setlists.find(item=>item.id===state.reader.setlistId); const index=setlist?.entries.findIndex(entry=>entry.id===state.reader.entryId); const entry=setlist?.entries[index+delta]; if (entry) { state.reader={id:entry.songId,semitones:entry.semitones,setlistId:setlist.id,entryId:entry.id}; window.scrollTo(0,0); render(); } }
document.addEventListener('click', async event => {
  const target=event.target.closest('button'); if (!target || target.disabled || state.busy || state.pendingAction) return;
  state.pendingAction = target.dataset.action || target.dataset.resolveId || 'navigation';
  try {
    if(target.dataset.resolveId) {
      const keepLocal=target.dataset.keep==='true';
      const question=keepLocal ? '¿Conservar tus cambios para enviarlos al grupo al sincronizar?' : '¿Descartar tus cambios locales y usar la versión del grupo?';
      if(!window.confirm(question)) return;
      const result=await invoke('resolve_cloud_conflict',{id:target.dataset.resolveId,keepLocal});state.library=result.library;state.cloudStatus=result.status;render();return;
    }
    if (target.dataset.action && actions[target.dataset.action]) { target.disabled=true; try { await actions[target.dataset.action](); } finally { target.disabled=false; } }
    else if (target.dataset.tab) navigate(target.dataset.tab, render);
    else if (target.dataset.song) openSong(target.dataset.song);
    else if (target.dataset.setlist) setlistEditor(state.library.setlists.find(item=>item.id===target.dataset.setlist));
    else if (target.dataset.move !== undefined) { captureSetlist(); const index=Number(target.dataset.move); const other=index+Number(target.dataset.delta); [state.editingSetlist.entries[index],state.editingSetlist.entries[other]]=[state.editingSetlist.entries[other],state.editingSetlist.entries[index]]; drawSetlistEditor(); }
    else if (target.dataset.remove !== undefined) { captureSetlist(); state.editingSetlist.entries.splice(Number(target.dataset.remove),1); drawSetlistEditor(); }
    else if (target.dataset.readEntry) { captureSetlist(); if (!state.editingSetlist.name.trim()) { document.querySelector('#form-error').textContent='Escribe un nombre antes de abrir el repertorio.'; return; } const entry=state.editingSetlist.entries.find(item=>item.id===target.dataset.readEntry); if (await mutate('save_mobile_setlist',{setlist:state.editingSetlist})) { closeDialog(); openSong(entry.songId,{setlistId:state.editingSetlist.id,entryId:entry.id,semitones:entry.semitones}); } }
  } catch(error) { notify(String(error)); }
  finally { state.pendingAction = null; }
});
document.addEventListener('input',event=>{ if(event.target.id==='search') { state.query=event.target.value; document.querySelector('#song-list').innerHTML=songList(); } });
document.addEventListener('change',event=>{ if(event.target.id==='add-to-set' && event.target.value) { captureSetlist(); state.editingSetlist.entries.push({id:crypto.randomUUID(),songId:event.target.value,semitones:0}); drawSetlistEditor(); } });
document.addEventListener('submit',async event=>{
  const formId = event.target.getAttribute('id');
  if (!['song-form','setlist-form','cloud-form'].includes(formId)) return;
  event.preventDefault(); if(state.busy || state.submitting) return;
  state.submitting = formId;
  const submit=event.target.querySelector('[type=submit]'); submit.disabled=true;
  try {
    let result;
    if(formId==='cloud-form') {
      if(state.syncing) return;
      const data=new FormData(event.target);
      state.syncing=true;
      showActivity('Conectando…');
      try {
        const report=await invoke('connect_cloud',{url:String(data.get('url')||''),token:String(data.get('token')||''),writeEnabled:data.get('writeEnabled')==='on'});
        state.library=report.library;state.cloudStatus=report.status;state.syncing=false;render();notify(`${state.library.songs.length} canciones disponibles. La copia local funciona sin Internet.`);
      } finally {state.syncing=false; showActivity();}
      return;
    }
    if(formId==='song-form') { const data=Object.fromEntries(new FormData(event.target)); data.id=data.id||null; data.bpm=data.bpm ? Number(data.bpm) : null; result=await mutate('save_mobile_song',{draft:data,baseCloudVersion:state.editingCloudVersion}); }
    else { captureSetlist(); result=await mutate('save_mobile_setlist',{setlist:state.editingSetlist}); }
    if(result) { closeDialog(); render(); notify(state.cloudStatus.configured && state.cloudStatus.writeEnabled && formId==='song-form' ? 'Guardado localmente; se enviará a Turso.' : 'Guardado en este dispositivo.'); }
  } catch(error) { const alert=event.target.querySelector('#form-error'); if(alert) alert.textContent=String(error); if(formId==='cloud-form')notify(String(error)); }
  finally { state.submitting = null; submit.disabled=false; }
});

function render() {
  applyTheme();
  state.readerRequest++;
  if (state.reader) { renderReader(); return; }
  root.innerHTML = screenMarkup();
}
async function renderReader() {
  const context = state.reader;
  const request = ++state.readerRequest;
  if (!songById(context.id)) { state.reader = null; render(); return; }
  try {
    const song = await invoke('mobile_rehearsal_view', { id: context.id, semitones: context.semitones });
    if (state.reader !== context || request !== state.readerRequest) return;
    root.innerHTML = shell(readerMarkup(song, context), { reading: true });
  } catch (error) { notify(String(error)); }
}
function songEditor(song = null) {
  state.editingCloudVersion = song ? (state.cloudStatus.versions?.[song.id] ?? 0) : null;
  showDialog(songEditorMarkup(song), 'song');
}
function drawSetlistEditor() { showDialog(setlistEditorMarkup(), 'setlist'); }
function openSong(id, context = {}) { openReader(id, context, render); }

export function start() {
  root.innerHTML = loading('Abriendo tu cancionero…');
  installNavigation(render);
  applyTheme();
  if (!hasTauri) {
    root.innerHTML = message('Proyecta Ensayo', 'Abre la aplicación Android para acceder a tu cancionero local.');
    return;
  }
  Promise.all([invoke('get_mobile_library'), invoke('get_cloud_status')])
    .then(([data, status]) => {
      state.library = data;
      state.cloudStatus = status;
      render();
      if (state.cloudStatus.configured) setTimeout(() => syncCloud(false, true), 0);
    })
    .catch(error => {
      root.innerHTML = message('No se pudo abrir el cancionero', String(error) + '. Cierra y vuelve a abrir la aplicación; conserva sus datos para recuperarlos.');
    });
  setInterval(() => {
    if (!document.hidden && !modal.open && !state.reader && state.cloudStatus.configured) syncCloud(false, true);
  }, 30000);
}
