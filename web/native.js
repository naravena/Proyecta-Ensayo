// Native-feeling Android WebView integrations (safe fallbacks when plugins are absent).
let wakeLock = null;
let wakeWanted = false;

async function acquireWakeLock() {
  if (!wakeWanted || document.hidden || wakeLock) return;
  try {
    if ('wakeLock' in navigator) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    }
  } catch { /* Ignore unsupported or denied wake lock outside active gesture. */ }
}

export async function setKeepScreenOn(enabled) {
  wakeWanted = Boolean(enabled);
  if (wakeWanted) {
    await acquireWakeLock();
    return;
  }
  const current = wakeLock;
  wakeLock = null;
  if (current) {
    try { await current.release(); } catch { /* Already released. */ }
  }
}

export function haptic(kind = 'selection') {
  if (typeof navigator?.vibrate !== 'function') return;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const pattern = kind === 'confirm' ? [12, 24, 12] : kind === 'error' ? [18, 28, 18] : 8;
  try { navigator.vibrate(pattern); } catch { /* Ignore blocked vibration without gesture. */ }
}

export function installNativeBehavior() {
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && wakeWanted) acquireWakeLock();
  });

  // Prevent browser long-press context menu on non-editable UI controls.
  document.addEventListener('contextmenu', event => {
    if (event.target.closest('input, textarea, .lyrics, .chart, .song-notes')) return;
    event.preventDefault();
  });
}
