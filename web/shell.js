import { state } from './state.js';
import { icon } from './components.js';

export const destinations = [
  { id: 'library', icon: 'music', label: 'Canciones' },
  { id: 'setlists', icon: 'list', label: 'Repertorios' },
  { id: 'live', icon: 'remote', label: 'Control' },
  { id: 'viewer', icon: 'viewer', label: 'Visor' },
  { id: 'connect', icon: 'link', label: 'Conectar' },
];

export function shell(content, { reading = false } = {}) {
  if (state.qrScanning) {
    return `<div class="qr-scanner-hud" role="dialog" aria-label="Escáner QR de Proyecta">
      <header class="qr-hud-topbar">
        <button type="button" class="icon-button qr-hud-cancel" data-action="cancel-qr" aria-label="Cancelar escáner">${icon('back')}</button>
        <span class="topbar-title">Escanea el QR de Proyecta</span>
      </header>
      <div class="qr-hud-center">
        <div class="qr-reticle" aria-hidden="true"></div>
        <p class="qr-hud-hint">Apunta al código QR de Control o Escenario en Proyecta Windows</p>
      </div>
      <div class="qr-hud-actions">
        <button type="button" class="button" data-action="cancel-qr">Cancelar</button>
      </div>
    </div>`;
  }
  if (state.tab === 'viewer' && state.viewer?.clean && state.lanSession?.connected) {
    return `<div class="shell shell-clean"><main id="content" tabindex="-1">${content}</main></div>`;
  }
  return `<div class="shell ${reading ? 'shell-reading' : ''}">
    <header class="topbar"><span class="brand">Proyecta Ensayo</span>
      <button class="icon-button" data-action="theme" aria-label="${state.dark ? 'Activar tema claro' : 'Activar tema oscuro'}">${icon('sun')}</button>
    </header>
    <main id="content" tabindex="-1">${content}</main>
    <nav class="bottom-nav" aria-label="Principal">${destinations.map(item => `<button type="button" data-tab="${item.id}" ${state.tab === item.id ? 'aria-current="page"' : ''}>${icon(item.icon)}<span>${item.label}</span></button>`).join('')}</nav>
  </div>`;
}
