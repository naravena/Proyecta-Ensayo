# Rediseño de Proyecta Ensayo

## Alcance y punto de partida

Fase 0 revisada el 2026-12-08 sobre `2e7e6b6`: **solo documentación**.
No se cambian pantallas, comportamiento, esquemas, dependencias, núcleo o firma.
No se genera APK ni se lanzan workflows. El checkout original solo mostraba
`?? crates/docs/`: referencias del usuario conservadas intactas. El plan de
rediseño local estaba vacío y no versionado; se crea este documento en el
worktree aislado. [Inventario de referencias y decisiones](design/README.md).

Leyenda: **V** cambio visual; **R** reorganización de función existente;
**N** comportamiento nuevo con alcance y pruebas propios; **F** función
pendiente fuera del alcance. El plan de fases 1–5 se definió en fase 0; el estado actualizado de fase 1
se registra abajo. Las funciones N no quedan autorizadas por aparecer en el plan.

## Comparación trazable del diseño con el código

Los nombres de funciones permiten localizar la evidencia mediante búsqueda en
los archivos enlazados. Una acción en un PNG no demuestra implementación.

| Área y evidencia actual | Diferencia observada | Clasificación y decisión |
| --- | --- | --- |
| [app.js](../web/app.js): `shell`, `render`, `songList`; [styles.css](../web/styles.css): `.song-card`, `.bottom-nav` | Tarjetas actuales, alta en cabecera; diseño con filas, FAB, chips, compás y menús | V para estilo/metadatos; R para ubicar acciones; N para filtro En repertorios, ausente de `sortedSongs` |
| [app.js](../web/app.js): `tab`, `reader`, `query`, `openSong`, `popstate` | Tres pestañas existentes; lector fuera de shell y editor/repertorio en diálogo frente a editor como pantalla y tablet con rail/doble panel | R; acordar pila Atrás y borradores antes de trasladar vistas |
| [app.js](../web/app.js): `renderReader`, `chartMarkup`, `actions`; [adaptador](../src-tauri/src/lib.rs): `mobile_rehearsal_view` | ±12, restaurar, acordes y tamaño 16–34 ya existen; diseño usa switch y controles compactos | V/R; mantener transposición Rust, nunca convertir cambio temporal en edición original |
| [app.js](../web/app.js): `songEditor`, submit `song-form` | Crear/editar ya existen; diseño añade modos y editor completo; omite acordes generales admitidos por código | R/V; preservar campos y `baseCloudVersion`; tonalidad original solo se modifica al guardar editor |
| [app.js](../web/app.js): `setlistEditor`, `drawSetlistEditor`, `save-key`, `moveSong` | Repertorios locales, entradas repetidas con UUID/tono propio, orden por botones y anterior/siguiente ya existen; diseño los integra en pantalla y tablet | R/V; N si se exige arrastre; mantener alternativa accesible |
| [app.js](../web/app.js): cambio `add-to-set`, `save-key` | Hoy se añade desde repertorio con semitonos 0; luego se guarda tono desde lector. Diseño añade desde canción/lector seleccionando destino y tono actual | R para acceso a capacidad existente; N para flujo compuesto selección/confirmación y guardado de nueva aparición con tono. No deduplicar por songId |
| [app.js](../web/app.js): `importFile`; [adaptador](../src-tauri/src/lib.rs): `import_mobile_songs` | JSON/ChordPro, límite 16 MB, resumen importadas/omitidas; diseño añade panel y promete revisar antes de sobrescribir | R/V para panel; N para previsualización/resolución de duplicados. Conservar importación aditiva actual mientras no se acuerde otro contrato |
| [app.js](../web/app.js): `exportSongs`; [adaptador](../src-tauri/src/lib.rs): `export_mobile_library` | Solo JSON de todas las canciones, con notas y sin repertorios; diseño permite ChordPro y exportar canción individual | R/V para panel JSON; N para serialización ChordPro y selección individual; no habilitar acciones sin implementar |
| [app.js](../web/app.js): `cloudPanel`, `syncCloud`, `mutate`, intervalo | Conexión/descarga, solo lectura, pendientes, última sincronización, desconexión y envío manual existen. Diseño separa guardar ajustes y sincronizar, muestra offline y promete reanudar envío | R/V para estado real; N para guardar ajustes sin red y reenvío fiable por conectividad; intervalo actual hace pull, no push |
| [cloud.rs](../crates/songbook-store/src/cloud.rs): `CloudStatus`, `ConflictSummary`, `resolve_cloud` | Elección local/remota existente; UI muestra título/borrado remoto y confirmación nativa, no versiones completas. Diseño compara tono/BPM/notas/letra y permite posponer | R para elección/posponer sin resolver; N para DTO seguro y cálculo de diferencias. No afirmar «sin diferencias» sin comparar; nunca incluir token |
| [adaptador](../src-tauri/src/lib.rs): `songbook_url`, `download_mobile_songbook` | URL Escenario pegada, IP local HTTP, sin proxies/redirecciones, timeout y tamaño limitado; importa al descargar. Diseño muestra PC encontrado y conteo antes de confirmar | R/V para panel; N para descubrimiento/preconsulta y revisión de duplicados; no es sync bidireccional |
| [TURSO](TURSO.md), [cliente](../crates/turso-sync/src/lib.rs) | Existen revisiones técnicas de canciones, no historial móvil de interpretaciones/participantes ni sync de repertorios | F: historial de ensayo, cuentas por persona, sync repertorios/escritorio, QR integrado, metrónomo, autoscroll, proyección; no incluir por inferencia |

## Responsabilidades, duplicaciones y riesgos concretos

1. **Estado/UI/red mezclados:** [app.js](../web/app.js) concentra HTML, eventos, navegación, preferencias, borradores y planificación de sync. `render` sustituye `innerHTML`; `drawSetlistEditor` reconstruye diálogo y `captureSetlist` recupera nombre/fecha. Extraer presentación por pantalla y controlador de diálogos al tocarlos, no migrar framework ni separar todo preventivamente. Comprobar foco/cursor/scroll tras render.
2. **Atrás y borradores:** `openSong` apila history, mientras `popstate` cierra modal y descarta lector sin restaurar contexto anterior. Cerrar editor no confirma cambios. Son observaciones estáticas, no fallos Android reproducidos. Definir pruebas de Atrás/cancelar/volver al repertorio antes de reorganizar navegación.
3. **Guardado frente a estado remoto:** `mutate` guarda y después espera `refreshCloudStatus`; si esta consulta falla puede aparentar fallo pese al guardado confirmado. Además programa push por `command.includes('song')`, clasificación dependiente del nombre. Separar resultado local de aviso sync al trabajar esa área, con prueba de fallo posterior al guardado.
4. **Offline no medido:** `cloudHint` usa configuración/pendientes/conflictos, no conectividad real. El intervalo de 30 s opera fuera del lector/modal y descarga; incluye Conectar además de biblioteca. Un push ocupado puede omitirse y no existe listener de reconexión que garantice reenvío. Los textos del diseño no son el comportamiento actual.
5. **Tokens parciales y objetivos táctiles:** [styles.css](../web/styles.css) tiene colores claro/oscuro, pero repite `#6154c7` en marca/acentos/primarios y define medidas/radios por selector. `.view-options button` mide 42 px y `.entry-actions button` 44 px frente al objetivo de 48 dp del diseño. Centralizar tokens semánticos/mínimos en fase 1; comprobar escala real del WebView.
6. **Adaptación limitada:** breakpoint 650 px para tarjetas/márgenes, máximo 850, sin rail/doble panel. Safe areas solo arriba/abajo en algunas barras; diálogos con `100dvh`, sin especificación para teclado, laterales o texto 200 %. Requiere comprobación real; no declarar un defecto de dispositivo solo por leer CSS.
7. **Acordes:** `chartMarkup` reconoce unidades entre corchetes, preserva espacios y usa monospace para líneas planas; `.chart` desplaza horizontalmente. No aplicar wrap genérico para eliminar desbordamiento: rompería alineación. Mantener escape de importados y prueba legacy `//` del smoke.
8. **Duplicación de contratos:** JSON `{formatVersion,songs}` y despacho CRUD aparecen en [adaptador Tauri](../src-tauri/src/lib.rs) y [browser_bridge](../crates/songbook-store/examples/browser_bridge.rs). El puente no implementa sync real/LAN/plugins. Si cambia un contrato, comprobar paridad de ambas rutas; no convertir el puente en negocio alternativo.
9. **Persistencia:** [SongbookStore](../crates/songbook-store/src/lib.rs) guarda documento completo en `rehearsal_state` y [cloud.rs](../crates/songbook-store/src/cloud.rs) metadatos cloud transaccionales aparte. No cambiar modelo/migraciones para imitar una tabla visual. Borrar canción elimina referencias locales; las apariciones necesitan conservar UUID, no solo songId.
10. **Comparación de conflictos:** `ConflictSummary` solo devuelve id/título/remoteDeleted. Las versiones completas no están disponibles en web. Ampliar API de lectura deliberadamente si se aprueba comparación; nunca reutilizar `cloud_config` como DTO de UI porque contiene credenciales.

## Fases y puertas de salida

### Fase 0 · Revisión y planificación — completada

- [x] Leer AGENTS y registrar estado previo sin alterar archivos del usuario.
- [x] Inventariar 14 referencias, pantallas/paneles/variantes y faltantes.
- [x] Trazar capacidades, diferencias V/R/N/F y riesgos concretos.
- [x] Comprobar punto de partida y documentar alcance/fallos previos.
- [x] Proponer tareas y criterios verificables de fases 1–5 sin iniciarlas.

### Fase 1 · Base visual y contratos de interacción — completada

Dependencia: fase 0 y resolver procedencia/disponibilidad de referencias y
decisiones pendientes del [inventario](design/README.md).

- [x] Definir tokens M3 de color, tipografía, espaciado, estados, foco, iconos y controles de 48 dp; claro/oscuro desde el inicio.
- [x] Definir componentes reutilizables: cabecera, navegación inferior/rail, botones, campos, banners, diálogos/paneles y feedback. Reglas de música/sync siguen en Rust.
- [x] Especificar pila de navegación, retorno de lector/editor, borradores y cancelación; separar N de simples traslados.
- [x] Posponer los N y no añadir sus acciones; registrar ambigüedad original/transportado como pendiente antes de fase 4.
- [x] Resolver el cierre del smoke en Windows sin sustituir Rust/SQLite por mocks.

Salida: catálogo mínimo de componentes y matriz claro/oscuro × teléfono/tablet,
incluyendo horizontal, teclado, áreas de sistema y texto 200 %. Validar foco,
objetivos táctiles, contraste y Atrás; smoke real verde o limitación previa
reproducida y explícita. No rediseñar todas las pantallas en esta fase.

### Fase 2 · Canciones y gestión de archivos — no iniciada

Dependencia: fase 1; decisiones sobre filtro, selección y formatos.

- [ ] Adaptar lista, búsqueda, vacíos/sin resultados, alta y menú de acciones.
- [ ] Reubicar importación/exportación actuales sin modificar deduplicación ni perder notas/campos.
- [ ] Decidir explícitamente si se implementan filtro En repertorios, exportación individual/ChordPro y previsualización; si no, no mostrarlos como disponibles.

Salida: CRUD/búsqueda/escape de importados sin regresiones, JSON reimportable,
duplicados conservados y cancelación sin cambios; selección/errores de archivo
en Android real. Claro/oscuro y ambos tamaños, también con lista vacía.

### Fase 3 · Lector y editor — no iniciada

Dependencias: fases 1–2, navegación y preservación de campos.

- [ ] Adaptar lector, transposición, restaurar, acordes y tamaño sin duplicar reglas Rust.
- [ ] Adaptar editor nuevo/existente, validaciones/errores y borrador conservando acordes generales, notas y versión base cloud.
- [ ] Cubrir ChordPro por sílaba, líneas legacy/monospace, acordes largos y letra grande sin desalinear texto.

Salida: ±12/restaurar no cambian original; edición de original solo al guardar
editor; foco/teclado/Atrás correctos y sin pérdida de campos. Matriz responsive
y temas; smoke real de transporte y edición.

### Fase 4 · Repertorios y lector tablet — no iniciada

Dependencias: fase 3 y componentes adaptativos de fase 1.

- [ ] Adaptar gestión local y panel tablet simultáneo sin cambiar persistencia.
- [ ] Mantener repetidas, UUID de aparición, orden y anterior/siguiente; decidir arrastre y alternativa accesible.
- [ ] Si se aprueba flujo nuevo, añadir desde lector eligiendo repertorio y tono actual u original por nueva aparición.

Salida: dos apariciones conservan tonos independientes tras reinicio; guardar
tono no cambia original ni otra aparición; quitar/ordenar no elimina canción;
teléfono/tablet, temas, horizontal y texto ampliado.

### Fase 5 · Conectar, conflictos y cierre transversal — no iniciada

Dependencias: fases 1–4; decisiones N de sincronización/LAN y DTO de comparación.

- [ ] Reorganizar Turso/Wi-Fi/archivo, solo lectura, pendientes, error y desconexión con mensajes fieles al resultado local/remoto.
- [ ] Preservar elección explícita local/remota; comparación detallada solo con API aprobada y probada; posponer no modifica resolución.
- [ ] Decidir separadamente guardar ajustes offline, reenvío por reconexión y detección/preconsulta LAN; no anunciarlos si siguen pendientes.
- [ ] Cerrar matriz de accesibilidad/adaptación, regresión offline, persistencia y actualización conservando datos.

Salida: pruebas Rust separadas, smoke real y pruebas Android de selector/LAN,
token caducado, falta de red, conflicto con edición/borrado, reintento y
desconexión. Token ausente de estado/exportación/logs. Repertorios locales;
sin incorporar F. APK/workflows se dejan al usuario.

## Validación reproducible y línea base

Windows/PowerShell, Node v22.13.0, Cargo 1.100.1, locks sin modificar.
Se instalaron dependencias existentes y Chromium, sin añadir paquetes.
Las suites Cargo se ejecutaron por separado, reutilizando `target` del checkout
original; el puente se compiló en el worktree. Sin conexión a Turso real ni PC.

| Comando | Resultado de fase 0 | Alcance / límite |
| --- | --- | --- |
| `node --check web/app.js` | OK | Sintaxis, no ejecución UI |
| `node --check tests/smoke.mjs` | OK | Sintaxis del harness |
| `cargo test -p proyecta-turso-sync --features local-tests --lib --locked` | OK: 2 pruebas | URLs, versiones/transacciones/reintentos/conflictos con libSQL local; no servicio remoto |
| `cargo test -p proyecta-songbook-store --locked` | OK: 8 pruebas; 0 doc-tests | Reinicio/rollback, datos dañados, reconciliación, cola offline, borrado, acuse tardío, editor antiguo y desconexión sin token |
| `npm.cmd ci` | OK: 4 paquetes, sin vulnerabilidades reportadas | Preparación con lock, no prueba de producto |
| `npx.cmd playwright install chromium` | OK | Preparación de navegador del smoke |
| `cargo build -p proyecta-songbook-store --example browser_bridge --locked` | OK | Adaptador de pruebas nativo, no APK |
| `node tests/smoke.mjs` | Aserciones llegan a PASS; proceso termina con código 1 por EBUSY al borrar SQLite temporal | Fallo previo del cierre del harness en Windows; no declarar comando verde |

Ejecutar siempre las dos suites Cargo en invocaciones distintas: unificar
features de libSQL local y rusqlite reúne motores SQLite nativos incompatibles.

El comando UI existente es `node tests/smoke.mjs`, documentado en
[README](../README.md) y [workflow Android](../.github/workflows/android.yml).
Cubre CRUD, búsqueda sin tildes, XSS, transporte, apariciones repetidas, tonos
independientes, recarga, limpieza al borrar, validación URL y anchos 360/800.
Recargar página no equivale a reiniciar SQLite: esto lo prueba el almacén.
No cubre selector Android, exportación por plugins, red Turso/LAN, conflictos
de UI, oscuro, teclado, horizontal ni retorno nativo Android.

No hay script npm `test` ni tareas VS Code versionadas.
[package.json](../package.json) solo ofrece Tauri e inicialización/compilación
Android: no ejecutarlos para este diagnóstico. Las herramientas de
[tools/turso](../tools/turso/package.json) tienen pruebas de esquema/importación,
ajenas a esta modificación documental. Las pruebas LAN de `songbook_url` están
en el adaptador Tauri y no se ejecutan mediante las dos suites anteriores.

### Fallo previo reproducido y limitaciones

El smoke imprimió `PASS: UI + real Rust/SQLite` tras completar sus aserciones,
pero terminó con `EBUSY: resource busy or locked, unlink .../library.sqlite3`
en la limpieza temporal. En [smoke.mjs](../tests/smoke.mjs), el `finally` hace
`bridge.stdin.end()` e inmediatamente elimina el directorio, sin esperar a la
salida del proceso Rust que mantiene la conexión SQLite abierta. Es una causa
compatible con el error observado en Windows, no una regresión del rediseño.
La fase 1 deberá esperar el cierre del puente antes de borrar el temporal y
comprobar código de salida 0. No se corrige en esta fase documental ni se repite
la suite sin cambios. El mensaje de error Rust para `connect_cloud` con URL
`example.com` es deliberado: el smoke verifica su rechazo, no es otro fallo.

Las capacidades descritas como existentes proceden de lectura del código y,
para los casos incluidos, de las pruebas anteriores. No se ha inspeccionado
una APK instalada ni validado LAN/Turso real, selectores nativos, actualización
de una instalación anterior o accesibilidad en dispositivo. No se presentan
esas comprobaciones como realizadas.

### Cierre documental

Se crean únicamente este plan y el inventario; AGENTS permanece intacto porque
no faltan reglas permanentes aplicables. La discrepancia de rutas y los PNG no
versionados quedan explícitos: las referencias deberán incorporarse de forma
deliberada antes de exigir reproducción visual desde un clon limpio.

La regla existente `/docs/*` de [.gitignore](../.gitignore) oculta documentación
nueva. Se añadieron explícitamente solo los dos Markdown de esta entrega al
índice de Git, sin cambiar esa regla ni incorporar los PNG del usuario.
`git diff --cached --check` y la comprobación de destinos de enlaces relativos
pasaron; no se modificaron código, locks ni AGENTS.


## Entrega de fase 1 · 2026-12-08

Al comenzar existían en el índice los dos documentos de fase 0; se conservaron.
Las referencias siguen en la carpeta no versionada del checkout original:
se releen el inventario y los PNG de navegación móvil/tablet sin moverlos.
No se cambia Rust, SQLite, contratos Tauri, núcleo, locks, AGENTS ni firma.
No se ejecutan APK ni workflows. Fases 2–5 permanecen sin iniciar.

### Base visual y módulos

| Archivo | Responsabilidad / decisión |
| --- | --- |
| [app.js](../web/app.js) | Entrada ES que inicia el controlador, sin plantillas ni estado global implícito |
| [controller.js](../web/controller.js) | Eventos/acciones, arranque, guardado y coordinación sync; mantiene guards de busy/sync y versión base del editor. No contiene HTML de pantallas |
| [state.js](../web/state.js) | Estado explícito de pestaña, lectura/request, edición, sync, preferencias, diálogo, acción/envío en curso. Preferencias conservan las claves localStorage existentes; no guarda tokens |
| [commands.js](../web/commands.js) | Único acceso a `window.__TAURI__.core.invoke`, conserva nombres, argumentos y tercer parámetro de plugins; normaliza errores sin registrar parámetros/credenciales |
| [navigation.js](../web/navigation.js) | Destinos válidos, abrir lector, Atrás/Adelante y restauración de pestaña/contexto. Invalidación de peticiones antiguas |
| [screens.js](../web/screens.js) | Plantillas extraídas de pantallas y formularios actuales: sin invoke, eventos ni escrituras DOM. No se implementan nuevos menús, filtros o paneles funcionales |
| [shell.js](../web/shell.js) | Cabecera y una sola navegación accesible, inferior móvil y rail desde 840 px; también envuelve lector. El panel simultáneo de repertorio del diseño queda en fase 4 |
| [components.js](../web/components.js), [feedback.js](../web/feedback.js) | Botones, iconos, vacíos/carga/error, mensajes, actividad, tema y ciclo de diálogo con nombre accesible, Escape y devolución de foco |
| [format.js](../web/format.js) | Escape HTML y normalización de búsqueda. Texto importado sigue escapado; slots de HTML son exclusivamente plantillas internas |
| [tokens.css](../web/tokens.css) | Colores semánticos M3 claro/oscuro, estados, fuentes, escalas tipográficas, espacios, radios, elevación, foco, mínimos 48 px y safe areas. Roboto solo si está instalada: sin descarga ni dependencia de red |
| [components.css](../web/components.css), [layout.css](../web/layout.css) | Contrato de clases de campos/botones/paneles/diálogos, navegación, superficies, feedback y estructura adaptativa. `theme-color` sigue la superficie del tema |
| [styles.css](../web/styles.css), [screens.css](../web/screens.css) | Entrada CSS y geometría específica conservada para migrar con cada pantalla. Alias semánticos evitan reescribir todo en fase 1; medidas particulares del lector/lista/formularios no se tokenizan por la fuerza |

No se crea un framework, clases, bus de eventos ni sistema de componentes
reactivo. Las plantillas se agrupan por responsabilidad y podrán dividirse por
pantalla en su fase, sin añadir capas vacías. Los campos compartidos son clases
CSS sobre elementos HTML nativos; no se introduce un generador de formularios.

### Contratos de interacción conservados y decisiones

- La navegación inferior cambia a rail con CSS, sin duplicar botones ocultos; destino seleccionado con `aria-current`. Se reserva espacio para navegación y safe areas en los cuatro bordes. No se dibujan barras Android falsas.
- Abrir canción apila una instantánea del contexto de lectura; Atrás vuelve a su pestaña y Adelante puede reabrirla. Cambiar pestaña reemplaza la entrada actual y limpia lector. Recargar vuelve al cancionero, como antes; no persiste borradores.
- Editor/repertorio siguen en diálogo. Cancelar/Escape descarta cambios sin guardar, como antes; no se añade confirmación ni autosave. Escapa primero el diálogo sin salir de la lectura; cierre programático restaura foco si su origen sigue montado. El panel de doble columna y edición como pantalla se posponen.
- Se mantienen request incremental y comparación por identidad del contexto en lector. Una respuesta tardía no puede sustituir otra pantalla. Las acciones asíncronas y envíos tienen guards explícitos además del botón desactivado; busy y syncing permanecen separados.
- El acceso nativo no decide reglas de negocio ni silencia errores. Se conserva la secuencia de guardado y consulta de estado, así como la planificación de push de altas, ediciones, bajas y descarga LAN (lista explícita en lugar de coincidencia de nombres). El riesgo previo de error al consultar estado después de guardar y las mejoras de reenvío quedan para fase 5.
- Los textos offline no prometen detección de conectividad ni reenvío garantizado. ChordPro exportado, selección individual, filtro, comparación detallada, descubrimiento LAN y guardado de ajustes sin red siguen pendientes. Ambigüedad del PNG original/transportado no bloquea esta base: no se implementa todavía ese panel.
- Se eligieron tokens a partir de las referencias M3, no se afirma extracción exacta de sus medidas. Se conserva alineación ChordPro/monospace y scroll horizontal de acordes; no se cambian reglas musicales.

### Validación de fase 1

- `node --check` sobre todos los módulos de web y el smoke: correcto.
- `cargo build -p proyecta-songbook-store --example browser_bridge --locked`: correcto; es un puente de pruebas, no una APK.
- `node tests/smoke.mjs`: **PASS y salida 0** tras los cambios finales de código. Conserva pruebas anteriores con Rust/SQLite reales y añade navegación inferior/rail, pestaña activa, Atrás/Adelante, apertura, tema persistido y cambio desde lector, rechazo de respuesta tardía y cancelación de borrador. También comprueba que dos submits simultáneos solo producen un guardado nativo y que el diálogo cabe en un viewport reducido de 390×400 (no equivale a teclado Android).
- Servidor de pruebas: lista exacta de recursos públicos JS/CSS/HTML; no habilita carpetas arbitrarias. Comprobados 404 de rutas ajenas, traversal normalizado, sufijos y consultas no permitidas.
- Corregido EBUSY de fase 0: el cierre espera el evento `close` del puente antes de borrar SQLite temporal; sin reintentos que oculten el fallo.
- Matriz de chrome comprobada en Chromium: 360×740, 740×360 horizontal y 1200×917, ambos temas y fuente raíz al 200 %, sin desbordamiento global y objetivos de navegación de al menos 48 px.
- Capturas locales de teléfono claro y lector tablet oscuro inspeccionadas. Mantienen contenido de pantallas actual; no se declara equivalencia completa con los diseños de fases posteriores.
- Las dos suites Rust ya estaban verdes en fase 0 (2 + 8 pruebas, invocaciones separadas). No se repiten al no modificar Rust/datos; sí se ejecuta el smoke requerido para cambios UI.

Pendiente de dispositivo real: aplicación de insets/colores por Android/WebView,
barra de gestos, teclado IME, escala de fuente Android y objetivos dp reales.
La simulación de viewport/texto no sustituye esa validación. Tampoco se validan
Turso real, LAN, plugins de selector/exportación o actualización de una APK.
La fase 2 debe consumir esta base y rediseñar lista/archivos sin implementar
funciones N por omisión ni perder campos o datos.
