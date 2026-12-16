import { state } from './state.js';
import { invoke } from './commands.js';
import { notify, showActivity, showDialog, closeDialog } from './feedback.js';
import { connectionStateMarkup, lanStateMarkup, conflictMarkup } from './connection-view.js';
import { scanQrCode, cancelQrScan, haptic } from './native.js';
import { navigate } from './navigation.js';

// Never display raw transport/SDK errors: they can contain credentials or URLs.
function safeError(error, lan = false) {
  const text = String(error).toLowerCase();
  if (lan) {
    if (text.includes('permiso') || text.includes('cámara') || text.includes('escáner')) return String(error);
    if (text.includes('caduc')) return 'El enlace ha caducado o no corresponde al rol indicado. Escanea de nuevo el QR del PC.';
    if (text.includes('16 mb')) return 'El cancionero supera el límite de 16 MB.';
    if (text.includes('actualiza')) return 'Actualiza Proyecta en el PC: esa versión aún no comparte esta función.';
    if (text.includes('role=stage') || text.includes('role=remote') || text.includes('enlace')) return 'Usa un enlace válido de Proyecta en tu red local (Control o Escenario).';
    return 'No se pudo conectar con Proyecta en el PC. Revisa la misma Wi-Fi y LAN de Proyecta. Tus canciones locales se conservan.';
  }
  if (text.includes('turso.io')) return 'Usa una URL *.turso.io sin rutas, parámetros ni credenciales.';
  if (text.includes('otra fuente')) return 'Este cancionero está vinculado a otra fuente. Exporta tus canciones antes de usar otra base.';
  if (text.includes('token') || text.includes('acceso') || text.includes('permis')) return 'Revisa el token exclusivo de esta base, su caducidad y sus permisos. Un token de lectura requiere solo consulta.';
  if (text.includes('tablas')) return 'La base aún no tiene las tablas de Proyecta.';
  if (text.includes('conflicto')) return 'El conflicto cambió o ya no está disponible. Actualiza el estado antes de elegir.';
  return 'No se pudo completar la operación con Turso. Revisa la red y reintenta.';
}

export function updateConnectionUI() {
  const status = document.querySelector('#connection-state');
  if (status) status.innerHTML = connectionStateMarkup();
  const lan = document.querySelector('#lan-state');
  if (lan) lan.innerHTML = lanStateMarkup();
  document.querySelectorAll('[data-connection],[data-review-conflict]').forEach(control => {
    control.disabled = state.syncing || (control.dataset.action === 'cloud-sync' && !state.cloudStatus.writeEnabled);
  });
}

function begin(operation) {
  if (state.syncing || state.busy || state.filePending) return null;
  state.syncing = true;
  state.connection.operation = operation;
  state.connection.error = '';
  state.connection.notice = '';
  const request = ++state.connection.request;
  showActivity(operation + '…');
  updateConnectionUI();
  return { request, revision: state.libraryRevision };
}

async function acceptReport(report, started) {
  if (started.request !== state.connection.request) return;
  if (started.revision !== state.libraryRevision) {
    // A local edit completed while the network was pending: do not replace it
    // with an older report. Re-read the canonical SQLite state instead.
    const revision = state.libraryRevision;
    const [library, status] = await Promise.all([invoke('get_mobile_library'), invoke('get_cloud_status')]);
    if (revision !== state.libraryRevision || started.request !== state.connection.request) return;
    state.library = library;
    state.cloudStatus = status;
  } else {
    state.library = report.library;
    state.cloudStatus = report.status;
  }
  state.libraryRevision++;
}

function finish(started, render, { keepForm = false } = {}) {
  if (started.request !== state.connection.request) return;
  state.syncing = false;
  state.connection.operation = '';
  showActivity();
  updateConnectionUI();
  const typing = document.activeElement?.matches('input,textarea,select');
  if (!keepForm && !state.reader && !document.querySelector('#modal').open && !typing) render();
}

export async function syncCloud(push, quiet, render) {
  if (!state.cloudStatus.configured || document.querySelector('#modal').open || (quiet && document.activeElement?.matches('input,textarea,select'))) return;
  if (push && !state.cloudStatus.writeEnabled) return;
  const started = begin(push ? 'Sincronizando pendientes' : 'Actualizando sin enviar');
  if (!started) return;
  try {
    const report = await invoke('sync_cloud', { push });
    await acceptReport(report, started);
    state.connection.notice = `${report.sent} ${report.sent === 1 ? 'cambio enviado' : 'cambios enviados'}; copia local actualizada.${state.cloudStatus.conflicts.length ? ' Hay conflictos que requieren revisión.' : ''}`;
    if (!quiet) notify(state.connection.notice);
    if (push && report.sent > 0 && state.cloudStatus.pending > 0 && state.cloudStatus.writeEnabled) {
      setTimeout(() => syncCloud(true, true, render), 500);
    }
  } catch (error) {
    state.connection.error = safeError(error);
    if (!quiet) notify(state.connection.error, { actionLabel: 'Reintentar', onAction: () => syncCloud(push, false, render) });
  } finally { finish(started, render); }
}

export async function connectCloud(form, render) {
  const started = begin('Guardando conexión y descargando');
  if (!started) return;
  const data = new FormData(form);
  const args = { url: String(data.get('url') || ''), token: String(data.get('token') || ''), writeEnabled: data.get('writeEnabled') === 'on' };
  // The token is only transient input to the native command, never presentation state.
  form.elements.token.value = '';
  let success = false;
  try {
    const report = await invoke('connect_cloud', args);
    await acceptReport(report, started);
    success = true;
    state.connection.notice = 'Configuración guardada y descarga completada. La copia local funciona sin Internet; no se han enviado tus pendientes.';
    notify(state.connection.notice);
  } catch (error) {
    state.connection.error = safeError(error);
    form.querySelector('#form-error').textContent = state.connection.error;
  } finally {
    args.token = '';
    finish(started, render, { keepForm: !success });
  }
}

export async function disconnectCloud(render) {
  const started = begin('Desconectando');
  if (!started) return;
  try {
    await acceptReport(await invoke('disconnect_cloud'), started);
    state.connection.notice = 'Configuración del token eliminada. Canciones y repertorios conservados en este dispositivo.';
    notify(state.connection.notice);
  } catch (error) { state.connection.error = safeError(error); }
  finally { finish(started, render); }
}

export async function downloadSongs(render) {
  const started = begin('Descargando del PC');
  if (!started) return;
  state.connection.lanError = '';
  state.connection.lanNotice = '';
  const input = document.querySelector('#lan-url');
  try {
    const result = await invoke('download_mobile_songbook', { url: input.value });
    let status = state.cloudStatus;
    try { status = await invoke('get_cloud_status'); }
    catch { state.connection.error = 'La descarga local terminó, pero no se pudo consultar el estado de sincronización.'; }
    await acceptReport({ library: result.library, status }, started);
    input.value = '';
    state.connection.lanNotice = `${result.summary.imported} ${result.summary.imported === 1 ? 'canción añadida' : 'canciones añadidas'}; ${result.summary.skipped} ${result.summary.skipped === 1 ? 'duplicada omitida' : 'duplicadas omitidas'}. Disponibles sin Internet. No se han enviado ediciones al PC.`;
    notify(state.connection.lanNotice);
    if (result.summary.imported > 0 && state.cloudStatus.configured && state.cloudStatus.writeEnabled) {
      setTimeout(() => syncCloud(true, true, render), 300);
    }
  } catch (error) { state.connection.lanError = safeError(error, true); }
  finally { finish(started, render, { keepForm: true }); }
}

export async function connectLanLink(url, render, { fromIncoming = false } = {}) {
  const cleanUrl = String(url || '').trim();
  if (!cleanUrl) {
    state.connection.lanError = 'Pega o escanea un enlace válido de Proyecta en tu red local.';
    updateConnectionUI();
    return;
  }
  const started = begin('Conectando con Proyecta en red local');
  if (!started) return;
  state.connection.lanError = '';
  state.connection.lanNotice = '';
  const input = document.querySelector('#lan-url');
  if (input) input.value = '';
  try {
    const session = await invoke('connect_lan_session', { url: cleanUrl });
    state.lanSession = session;
    state.remote = { loading: false, pending: false, error: '', snapshot: null };
    state.viewer = { loading: false, error: '', snapshot: null, output: state.viewer?.output || 'projector', clean: false };
    const roleLabel = session.role === 'remote' ? 'Control remoto' : 'Escenario / Proyección';
    state.connection.lanNotice = `Conectado (${roleLabel}) a ${session.hostLabel}.`;
    haptic('confirm');
    if (session.role === 'remote') {
      try { state.remote.snapshot = await invoke('get_lan_remote_state'); }
      catch (err) { state.remote.error = safeError(err, true); }
      navigate('live', render);
    } else {
      try { state.viewer.snapshot = await invoke('get_lan_viewer_state'); }
      catch (err) { state.viewer.error = safeError(err, true); }
      navigate('viewer', render);
    }
    notify(state.connection.lanNotice);
  } catch (error) {
    state.connection.lanError = safeError(error, true);
    haptic('error');
    if (fromIncoming && state.tab !== 'connect') {
      navigate('connect', render);
    }
    notify(state.connection.lanError);
  } finally {
    finish(started, render, { keepForm: true });
  }
}

export async function scanAndConnectQr(render) {
  if (state.qrScanning || state.syncing || state.busy) return;
  state.connection.lanError = '';
  state.connection.lanNotice = '';
  state.qrScanning = true;
  document.documentElement.classList.add('qr-scanning');
  render();
  let scanned = '';
  try {
    scanned = await scanQrCode();
  } catch (error) {
    const text = String(error);
    if (!text.toLowerCase().includes('cancel')) {
      state.connection.lanError = safeError(error, true);
      notify(state.connection.lanError);
    }
  } finally {
    state.qrScanning = false;
    document.documentElement.classList.remove('qr-scanning');
    render();
  }
  if (scanned) {
    await connectLanLink(scanned, render, { fromIncoming: true });
  }
}

export async function cancelQrAndRestore(render) {
  state.qrScanning = false;
  document.documentElement.classList.remove('qr-scanning');
  await cancelQrScan();
  render();
}

export async function downloadFromActiveSession(render) {
  const started = begin('Descargando del PC conectado');
  if (!started) return;
  state.connection.lanError = '';
  state.connection.lanNotice = '';
  try {
    const result = await invoke('download_from_lan_session');
    let status = state.cloudStatus;
    try { status = await invoke('get_cloud_status'); }
    catch { state.connection.error = 'La descarga local terminó, pero no se pudo consultar el estado de sincronización.'; }
    await acceptReport({ library: result.library, status }, started);
    state.connection.lanNotice = `${result.summary.imported} ${result.summary.imported === 1 ? 'canción añadida' : 'canciones añadidas'}; ${result.summary.skipped} ${result.summary.skipped === 1 ? 'duplicada omitida' : 'duplicadas omitidas'}. Disponibles sin Internet.`;
    notify(state.connection.lanNotice);
  } catch (error) {
    state.connection.lanError = safeError(error, true);
  } finally {
    finish(started, render, { keepForm: true });
  }
}

export async function disconnectLanSession(render) {
  const started = begin('Desconectando sesión LAN');
  if (!started) return;
  try {
    await invoke('disconnect_lan_session');
    state.lanSession = null;
    state.remote = { loading: false, pending: false, error: '', snapshot: null };
    state.viewer = { loading: false, error: '', snapshot: null, output: 'projector', clean: false };
    state.connection.lanNotice = 'Sesión LAN desconectada.';
    notify(state.connection.lanNotice);
  } catch (error) {
    state.connection.lanError = safeError(error, true);
  } finally {
    finish(started, render, { keepForm: true });
    if (state.tab === 'live' || state.tab === 'viewer') render();
  }
}

function remoteSignature(snap) {
  if (!snap) return '';
  return `${snap.version}:${snap.blankMode}:${snap.live?.entryId || ''}:${snap.live?.slideIndex ?? -1}:${snap.preview?.entryId || ''}:${snap.preview?.slideIndex ?? -1}:${snap.alert?.id || ''}:${snap.service.length}`;
}

export async function refreshRemoteState({ quiet = false } = {}, render) {
  if (!state.lanSession?.connected || state.lanSession.role !== 'remote') return;
  if (state.remote.pending || state.remote.loading) return;
  if (!quiet) {
    state.remote.loading = true;
    state.remote.error = '';
    if (state.tab === 'live') render();
  }
  try {
    const prevSig = remoteSignature(state.remote.snapshot);
    const prevErr = state.remote.error;
    const snap = await invoke('get_lan_remote_state');
    state.remote.snapshot = snap;
    state.remote.error = '';
    const changed = prevSig !== remoteSignature(snap) || Boolean(prevErr);
    if (state.tab === 'live' && (!quiet || (changed && !document.activeElement?.closest('#remote-alert-form')))) {
      render();
    }
  } catch (error) {
    const message = safeError(error, true);
    const hadError = state.remote.error === message;
    state.remote.error = message;
    if (!quiet) notify(message);
    if (state.tab === 'live' && (!quiet || (!hadError && !document.activeElement?.closest('#remote-alert-form')))) {
      render();
    }
  } finally {
    if (!quiet) state.remote.loading = false;
  }
}

export async function sendRemoteCommand(command, render) {
  if (!state.lanSession?.connected || state.lanSession.role !== 'remote') return;
  if (state.remote.pending) return;
  state.remote.pending = true;
  state.remote.error = '';
  const feedback = ['step_live', 'select_preview'].includes(command.type) ? 'selection' : 'confirm';
  try {
    const snap = await invoke('send_lan_control', { command });
    state.remote.snapshot = snap;
    haptic(feedback);
    if (state.tab === 'live') render();
  } catch (error) {
    state.remote.error = safeError(error, true);
    haptic('error');
    notify(state.remote.error);
    if (state.tab === 'live') render();
  } finally {
    state.remote.pending = false;
  }
}

function viewerSignature(snap) {
  if (!snap) return '';
  return `${snap.version}:${snap.blankMode}:${snap.live?.entryId || ''}:${snap.live?.slideIndex ?? -1}:${snap.alert?.id || ''}:${snap.service.length}:${snap.theme?.backgroundColor || ''}:${snap.theme?.textColor || ''}`;
}

export async function refreshViewerState({ quiet = false } = {}, render) {
  if (!state.lanSession?.connected) return;
  if (state.viewer.loading) return;
  if (!quiet) {
    state.viewer.loading = true;
    state.viewer.error = '';
    if (state.tab === 'viewer') render();
  }
  try {
    const prevSig = viewerSignature(state.viewer.snapshot);
    const prevErr = state.viewer.error;
    const snap = await invoke('get_lan_viewer_state');
    state.viewer.snapshot = snap;
    state.viewer.error = '';
    const changed = prevSig !== viewerSignature(snap) || Boolean(prevErr);
    if (state.tab === 'viewer' && (!quiet || changed)) {
      render();
    }
  } catch (error) {
    const message = safeError(error, true);
    const hadError = state.viewer.error === message;
    state.viewer.error = message;
    if (!quiet) notify(message);
    if (state.tab === 'viewer' && (!quiet || !hadError)) {
      render();
    }
  } finally {
    if (!quiet) state.viewer.loading = false;
  }
}

export function reviewConflict(id) {
  const conflict = state.cloudStatus.conflicts.find(item => item.id === id);
  if (!conflict) throw new Error('El conflicto ya no está disponible. Actualiza desde Turso.');
  state.connection.conflict = conflict;
  state.connection.keepLocal = null;
  showDialog(conflictMarkup(conflict), 'conflict');
}

export function chooseConflict(keepLocal) {
  state.connection.keepLocal = keepLocal;
  showDialog(conflictMarkup(state.connection.conflict, keepLocal), 'conflict-confirm');
}

export async function resolveConflict(render) {
  if (state.connection.keepLocal === null) return;
  const started = begin('Guardando elección de conflicto');
  if (!started) return;
  let success = false;
  try {
    const keepLocal = state.connection.keepLocal;
    await acceptReport(await invoke('resolve_cloud_conflict', { id: state.connection.conflict.id, keepLocal }), started);
    success = true;
    state.connection.notice = keepLocal ? 'Copia local conservada; elección preparada para una próxima sincronización con envío habilitado.' : 'Elección aplicada: se ha usado la versión compartida.';
  } catch (error) {
    state.connection.error = safeError(error);
    document.querySelector('#modal #form-error').textContent = state.connection.error;
  } finally {
    finish(started, render, { keepForm: true });
    if (success) { closeDialog(); render(); notify(state.connection.notice); }
  }
}
