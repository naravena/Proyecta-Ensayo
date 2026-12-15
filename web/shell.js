import { state } from './state.js';
import { esc } from './format.js';
import { icon } from './components.js';

export const destinations = [
  { id: 'library', icon: 'music', label: 'Canciones' },
  { id: 'setlists', icon: 'list', label: 'Repertorios' },
  { id: 'connect', icon: 'link', label: 'Conectar' },
];

export function shell(content, { reading = false } = {}) {
  const setlist = reading ? state.library.setlists.find(item => item.id === state.reader?.setlistId) : null;
  const themeIcon = state.dark ? 'sun' : 'moon';
  const themeButton = `<button type="button" class="icon-button" data-action="theme" aria-label="${state.dark ? 'Activar tema claro' : 'Activar tema oscuro'}">${icon(themeIcon)}</button>`;
  const topbar = reading
    ? `<header class="topbar topbar-reading">
        <button type="button" class="icon-button" data-action="back" aria-label="Volver">${icon('back')}</button>
        <span class="topbar-title">${esc(setlist?.name || 'Lector')}</span>
        <div class="topbar-actions">
          <button type="button" class="icon-button" data-action="edit-song" aria-label="Editar canción">${icon('edit')}</button>
          ${themeButton}
        </div>
      </header>`
    : `<header class="topbar"><span class="brand">Proyecta Ensayo</span><div class="topbar-actions">${themeButton}</div></header>`;

  return `<div class="shell ${reading ? 'shell-reading' : ''}">
    ${topbar}
    <div class="shell-scroll" id="shell-scroll">
      <div class="pull-indicator" id="pull-indicator" aria-hidden="true"><span class="m3-spinner"></span></div>
      <main id="content" tabindex="-1">${content}</main>
    </div>
    <nav class="bottom-nav" aria-label="Principal">${destinations.map(item => {
      const active = state.tab === item.id;
      return `<button type="button" data-tab="${item.id}" ${active ? 'aria-current="page"' : ''}>${icon(item.icon, { filled: active })}<span>${item.label}</span></button>`;
    }).join('')}</nav>
  </div>`;
}
