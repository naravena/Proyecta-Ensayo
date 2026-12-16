import { state } from './state.js';
import { esc } from './format.js';
import { button, empty } from './components.js';
import { chartMarkup } from './charts.js';

function nextStageContent(snapshot) {
  const cursor = snapshot.live;
  if (!cursor) return 'Sin proyección activa en directo';
  const index = snapshot.service.findIndex(item => item.id === cursor.entryId);
  const entry = index >= 0 ? snapshot.service[index] : null;
  if (!entry) return 'Sin siguiente elemento';
  if (cursor.slideIndex + 1 < entry.slides.length) {
    const next = entry.slides[cursor.slideIndex + 1];
    return `${next.label ? `${next.label} · ` : ''}${next.body}`;
  }
  const nextEntry = snapshot.service[index + 1];
  if (nextEntry) {
    return `${nextEntry.title}${nextEntry.slides[0]?.body ? ` — ${nextEntry.slides[0].body}` : ''}`;
  }
  return 'Fin del servicio';
}

function activeAlertFor(snapshot, output) {
  const alert = snapshot.alert;
  if (!alert) return null;
  if (output === 'projector' && (alert.destination === 'projector' || alert.destination === 'both')) return alert.text;
  if (output === 'stage' && (alert.destination === 'stage' || alert.destination === 'both')) return alert.text;
  return null;
}

function projectorCanvas(snapshot, entry, slide) {
  const isBlank = snapshot.blankMode === 'black';
  const theme = snapshot.theme || {};
  const bg = isBlank ? '#050609' : (theme.backgroundColor || '#050609');
  const fg = isBlank ? '#cac4d0' : (theme.textColor || '#ffffff');
  const align = theme.alignment || 'center';
  const alertText = activeAlertFor(snapshot, 'projector');

  return `<div class="viewer-projector-canvas ${isBlank ? 'is-blank' : ''}" style="--projector-bg:${esc(bg)};--projector-fg:${esc(fg)};text-align:${esc(align)}">
    ${alertText ? `<div class="viewer-alert-banner" role="status">${esc(alertText)}</div>` : ''}
    <div class="viewer-projector-body">${esc(isBlank ? 'Pantalla negra activa' : (slide?.body || 'Esperando proyección principal'))}</div>
  </div>`;
}

function stageCanvas(snapshot, entry, slide) {
  const alertText = activeAlertFor(snapshot, 'stage');
  const rawChords = slide?.chordsBody || entry?.chords || '';
  const cleanedChords = rawChords
    .split(/\r?\n/)
    .map(line => line.replace(/^\s*\/\/\s?/, ''))
    .join('\n')
    .trim();

  return `<div class="viewer-stage-canvas">
    ${alertText ? `<div class="viewer-alert-banner" role="status">${esc(alertText)}</div>` : ''}
    <div class="viewer-stage-section">
      <p class="eyebrow">Ahora en escenario${slide?.label ? ` · ${esc(slide.label)}` : ''}</p>
      <div class="viewer-stage-current">${esc(slide?.body || 'Esperando la proyección')}</div>
    </div>
    ${cleanedChords ? `<div class="viewer-stage-section">
      <p class="eyebrow">Acordes${entry?.key ? ` · ${esc(entry.key)}` : ''}</p>
      <div class="chart viewer-stage-chords" tabindex="0" aria-label="Acordes de escenario">${chartMarkup(cleanedChords)}</div>
    </div>` : ''}
    <div class="viewer-stage-grid">
      <div class="viewer-stage-box">
        <p class="eyebrow">Siguiente</p>
        <p class="viewer-stage-next">${esc(nextStageContent(snapshot))}</p>
      </div>
      <div class="viewer-stage-box">
        <p class="eyebrow">Notas de escenario</p>
        <p class="viewer-stage-notes">${esc(entry?.notes || (snapshot.role === 'stage' ? 'Sin notas privadas en este elemento' : 'Disponibles con QR de Escenario'))}</p>
      </div>
    </div>
  </div>`;
}

export function viewerMarkup() {
  const session = state.lanSession;
  if (!session?.connected) {
    return `<section class="viewer-view">
      <h1>Visor de proyecciones</h1>
      ${empty(
        'Mira las proyecciones en tiempo real',
        'Escanea el código QR de Proyección / Escenario o Control en Proyecta Windows para ver en tu pantalla la proyección principal o de escenario en modo solo lectura.',
        `${button('scan-qr', 'Escanear QR de Proyección', 'qr', 'primary')}<button type="button" class="button" data-tab="connect">Ir a Conectar</button>`,
      )}
    </section>`;
  }

  if (state.viewer.loading && !state.viewer.snapshot) {
    return `<section class="viewer-view"><h1>Visor de proyecciones</h1><div class="panel" role="status" aria-busy="true">Conectando con la proyección de ${esc(session.hostLabel)}…</div></section>`;
  }

  const snapshot = state.viewer.snapshot;
  if (!snapshot) {
    return `<section class="viewer-view">
      <h1>Visor de proyecciones</h1>
      <div class="connection-error" role="alert">${esc(state.viewer.error || 'No se pudo obtener la proyección actual.')}</div>
      <div class="page-actions">${button('viewer-refresh', 'Reintentar', 'reset', 'primary')}${button('scan-qr', 'Escanear nuevo QR', 'qr')}</div>
    </section>`;
  }

  const outputs = snapshot.outputs?.length
    ? snapshot.outputs
    : [{ id: 'projector', label: 'Principal', description: 'Proyección del auditorio' }, { id: 'stage', label: 'Escenario', description: 'Retorno con acordes' }];
  const selectedOutput = outputs.some(out => out.id === state.viewer.output) ? state.viewer.output : outputs[0].id;
  const outputMeta = outputs.find(out => out.id === selectedOutput) || outputs[0];
  const cursor = snapshot.live;
  const liveEntry = cursor ? snapshot.service.find(item => item.id === cursor.entryId) : null;
  const liveSlide = liveEntry?.slides?.[cursor?.slideIndex ?? -1] || null;
  const isClean = Boolean(state.viewer.clean);

  const outputCanvas = selectedOutput === 'stage'
    ? stageCanvas(snapshot, liveEntry, liveSlide)
    : projectorCanvas(snapshot, liveEntry, liveSlide);

  if (isClean) {
    return `<section class="viewer-clean-screen" aria-label="Visor en pantalla limpia">
      <div class="viewer-clean-toolbar">
        <span class="viewer-readonly-pill">Solo lectura · ${esc(outputMeta.label)}</span>
        <button type="button" class="button tonal" data-action="viewer-clean">Mostrar controles</button>
      </div>
      <p class="lan-live-status" data-lan-status role="status">${state.viewer.connectionState === 'reconnecting' ? (state.viewer.failures >= 2 ? 'Conexión interrumpida · contenido posiblemente desactualizado' : 'Reconectando · contenido posiblemente desactualizado') : 'Conectado'}</p>
      <div class="viewer-clean-content">${outputCanvas}</div>
    </section>`;
  }

  return `<section class="viewer-view">
    <div class="viewer-header">
      <div>
        <p class="eyebrow">Solo lectura · Visor · ${esc(snapshot.hostLabel)}</p>
        <h1>${esc(snapshot.serviceName || 'Proyección en vivo')}</h1>
      </div>
      <div class="viewer-header-actions">
        <button type="button" class="button tonal" data-action="viewer-clean">Pantalla limpia</button>
        <button type="button" class="button" data-action="disconnect-lan">Desconectar</button>
      </div>
    </div>

    <p class="lan-live-status" data-lan-status role="status">${state.viewer.connectionState === 'reconnecting' ? (state.viewer.failures >= 2 ? 'Conexión interrumpida · contenido posiblemente desactualizado' : 'Reconectando · contenido posiblemente desactualizado') : 'Conectado'}</p>

    ${state.viewer.error && state.viewer.connectionState !== 'reconnecting' ? `<p class="connection-error" role="alert">${esc(state.viewer.error)}</p>` : ''}

    <div class="viewer-layout">
      <div class="viewer-primary">
        <div class="filter-chips viewer-output-chips" role="group" aria-label="Seleccionar salida de proyección">
          ${outputs.map(out => `<button type="button" data-viewer-output="${esc(out.id)}" aria-pressed="${selectedOutput === out.id}">${esc(out.label)}</button>`).join('')}
        </div>
        <p class="helper viewer-output-hint">${esc(outputMeta.description)}${liveEntry ? ` · ${esc(liveEntry.title)}` : ''}</p>
        ${outputCanvas}
      </div>

      <aside class="viewer-supporting" aria-label="Información de proyección">
        <section class="panel viewer-info-panel">
          <h2>Salida activa: ${esc(outputMeta.label)}</h2>
          <p class="helper">Modo monitor de <strong>solo lectura</strong>. No altera lo que está proyectando el ordenador principal.</p>
          ${snapshot.role === 'stage' ? `<div class="page-actions"><button type="button" class="button primary" data-action="download-lan-session" data-connection>Descargar canciones offline</button></div>` : ''}
        </section>

        <section class="panel viewer-order-panel">
          <h2>Orden actual</h2>
          ${snapshot.service.length
            ? `<ol class="viewer-service-ol">${snapshot.service.map(entry => {
                const isLive = cursor?.entryId === entry.id;
                return `<li class="${isLive ? 'is-live' : ''}"><span>${esc(entry.title)}</span>${isLive ? '<strong>En directo</strong>' : ''}</li>`;
              }).join('')}</ol>`
            : '<p class="helper">Sin elementos en el servicio actual.</p>'}
        </section>
      </aside>
    </div>
  </section>`;
}
