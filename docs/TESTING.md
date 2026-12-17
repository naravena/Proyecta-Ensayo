# Validación por alcance

Selecciona las comprobaciones que puedan detectar el riesgo del cambio. Esta guía describe comandos disponibles, no una secuencia que deba ejecutarse completa en cada tarea. Los controles del workflow siguen siendo obligatorios para integrar/distribuir.

| Cambio | Comprobación pertinente |
| --- | --- |
| Solo documentación | Enlaces, rutas/comandos citados y diff; no compilar APK ni ejecutar regresiones de producto |
| Estilos, temas o composición | Inspección visual del área afectada en tamaños/temas relevantes; smoke si afecta interacción, foco, selectores o contenido |
| Lector, formularios, navegación o contratos frontend | Sintaxis de módulos modificados y smoke Rust/SQLite real; casos dirigidos al comportamiento cambiado |
| Persistencia/cola/conflictos | Suite del crate afectado; regresión específica y smoke si cambia el contrato con la interfaz |
| Núcleo compartido | Validar en su repositorio; actualizar el pin deliberadamente y comprobar sus consumidores |
| CI/configuración Android | Sintaxis/estructura, comandos afectados y restricciones de firma; empaquetado cuando sea necesario o solicitado |

## Comandos existentes

Desde la raíz, instala dependencias cuando falten o cambie el lockfile:

```sh
bun install --frozen-lockfile
```

Sintaxis de un módulo modificado:

```sh
node --check web/controller.js
```

Smoke con dominio Rust y SQLite reales:

```sh
cargo build -p proyecta-songbook-store --example browser_bridge --locked
bunx playwright install --with-deps chromium
node tests/smoke.mjs
```

## Regresión de Control y Visor (P1–P6)

```sh
bun install --frozen-lockfile
bunx playwright install chromium
bun run test:regression
```

La suite usa respuestas LAN sintéticas y Chromium; comprueba concurrencia, errores, respuestas tardías, barra de Control, lector, navegación y composición. Para el Visor de escenario incluye letra sin duplicados, acordes ChordPro y líneas alineadas `//`, siguiente diapositiva y siguiente canción, ajuste a pantalla estrecha, privacidad y cambio al modo limpio. El puente de pantalla completa Android se simula en estas pruebas: comprobar sus barras de sistema y Atrás en un dispositivo real sigue siendo necesario. `bun run test:smoke` ejecuta la suite anterior con Rust y SQLite reales, tras compilar el puente indicado arriba. Las peticiones simuladas no acreditan red Wi-Fi, cámara, ni Proyecta Windows.

Ejecución física 2026-12-16: Samsung SM-S901B, Android 16, APK de prueba SHA-256 `1f40108d2f6bd14d6e715d13f37db749433ee6277b262f203aeac839ba7abb26`. Se verificó que el certificado de la APK nueva coincide con el de la instalación existente y se instaló con `adb install -r`, sin desinstalar. `android-startup-smoke.py`: tres arranques aprobados; logcat incluyó avisos de ashmem y Chromium sobre la firma de su semilla de variaciones. `android-lan-scanner-smoke.py`: cancelar por botón y Atrás aprobados. `android-e2e-smoke.py`: biblioteca, canción sintética, transposición C a C# y navegación de repertorios aprobados. Estos recorridos no prueban el fallo LAN ni sustituyen la revisión visual humana.

La APK de pruebas comprobada en el Samsung antes de estas correcciones tenía SHA-256 `4c158486961b35c15bd3441f9ec6d1f1604457406840379b7be4a19420cde979`, versión 0.2.0 y fecha de instalación 2026-12-15. Ese binario se generó con HEAD `e6a8bb2`, el merge aún sin confirmar de `a7411f7` y cambios locales adicionales; **no corresponde exactamente a ningún commit**. Su certificado local de prueba es distinto del certificado histórico de CI registrado más abajo.

LAN física 2026-12-16: con Proyecta Windows declarado por el usuario como entorno de prueba aislado y la APK `1f40108d2f6bd14d6e715d13f37db749433ee6277b262f203aeac839ba7abb26`, el recorrido `python -X utf8 scripts/android-lan-live-regression.py --serial R3CT30MMYNV` comprobó en la interfaz del teléfono cambio de salida, una observación breve sin aviso, y activación y restauración de pantalla negra. La primera ejecución obtuvo 9 PASS y la segunda, con apertura explícita del Visor, 10 PASS; ambas sin FAIL ni BLOCKED. No comprueba de forma independiente la proyección del PC, ni reproduce o explica la intermitencia; lectura real del QR, descarga y conexiones de escenario permanecen pendientes de aceptación específica. La APK de esta ejecución precede a la corrección posterior de conservación del scroll.

Repetición LAN física sobre la APK final de esta revisión (`5dabe48e700191ad4b95623f0a2c3c0f0212e9ed4f9dd5ed6690187ab57beb26`): 10 PASS, 0 FAIL, 0 BLOCKED en `android-lan-live-regression.py`. Se comprobó el Visor, selección de ambas salidas y los controles de pantalla negra y restauración a través de la interfaz Android. La ventana de observación de sondeos fue breve; no hubo aviso, pero no se acredita la ausencia de intermitencia ni se determina su causa. No se verificó independientemente el estado de la proyección en el PC.

Estado de los defectos P1–P6: se han reproducido mediante regresión local los solapamientos de polling, las respuestas antiguas, el aviso ante un único fallo, la barra fuera del scroll, los controles de transporte duplicados, el recorte del visor, las etiquetas partidas y la distribución de herramientas. Se añadió estado compacto en Conectar y una prueba de borrador durante actualización. La causa del error intermitente observado con un PC real **sigue sin demostrarse**; la aceptación de comunicación real queda bloqueada sin servidor LAN aislado. La revisión visual humana en móvil y tablet, texto ampliado y apaisado sigue pendiente; los valores geométricos no sustituyen esa revisión. Los casos Android y sus identificadores A1–A7 se mantienen más abajo.

Reutiliza la instalación de Chromium y el binario del puente si siguen vigentes; recompila el puente si cambia Rust, sus dependencias o no corresponde a la revisión probada. El smoke ejecuta el dominio real, pero simula transporte remoto y selectores: no acredita TLS/token Turso, Wi-Fi ni Android real.

Las siguientes suites se ejecutan en invocaciones separadas:

```sh
cargo test -p proyecta-turso-sync --features local-tests --lib --locked
cargo test -p proyecta-songbook-store --locked
```

No las combines en una invocación Cargo con ambos paquetes y `local-tests`: libsql/core y rusqlite enlazan implementaciones SQLite distintas y pueden producir símbolos duplicados.

## Android y evidencia

El empaquetado habitual corresponde a GitHub Actions y a la acción del usuario. Mantén Node, SDK/NDK, firma y comandos del workflow como fuente operativa. Una APK generada no demuestra aceptación física ni integridad de una actualización.

Cuando corresponda, distingue lo comprobado de lo pendiente: instalación sobre la misma firma conservando datos, reinicio Android, teclado/insets, TalkBack, selector de archivos, tablet y red real. El detalle histórico está al final de [REDISENO.md](REDISENO.md).

Conserva la salida completa en local cuando sea necesario y muestra el resumen y los fallos relevantes. No uses filtros que oculten códigos de salida ni sustituyas aserciones fallidas por excepciones.

## Regresión de arranque Android

La [guía de pruebas de Android](https://developer.android.com/training/testing?hl=es-419) distingue pruebas locales y pruebas en dispositivos. Aquí se conservan las suites Rust y el smoke WebView simulado; el siguiente control usa ADB y la WebView/Tauri reales, sin framework adicional:

```sh
cargo run -p proyecta-android-scripts --bin android-startup-smoke --locked -- --serial SERIAL_ADB
```

Con una APK de prueba instalada y dispositivo autorizado, fuerza el cierre solo de esta app y verifica tres aperturas en frío sin pulsar Reintentar. No borra almacenamiento. Inspecciona la interfaz visible y consulta logcat de nivel error del último proceso; ejecuta solo con datos de prueba y revisa los registros antes de compartirlos. No prueba reinicio completo del teléfono ni garantiza cobertura de todos los tiempos de arranque.

Evidencia 2026-12-15: Samsung SM-S901B, Android 16, APK de CI `114c383` instalada como actualización sobre la preview existente sin desinstalar ni borrar datos. La APK anterior reprodujo `state not managed` en el tercero de tres arranques; la corregida abrió la biblioteca en los tres, sin Reintentar. El registro del último proceso contenía un aviso de `ashmem` y no una caída fatal. La biblioteca utilizada estaba vacía: esto no acredita conservación de canciones o repertorios durante una actualización. Después se desinstaló la instalación de prueba y se reinstaló la misma APK corregida: la primera apertura y otros dos arranques en frío mostraron la biblioteca sin Reintentar. Esto verifica una instalación limpia en ese dispositivo, no garantiza el resultado en todos los dispositivos. A1–A7 permanecen pendientes.

## Aceptación E2E manual en Android físico

El smoke anterior se ejecuta en Chromium, no en el móvil. Los siguientes casos son **manuales** y están pendientes hasta registrar una ejecución; no se necesita compilar una APK para preparar el plan. Selecciona los pertinentes según el cambio, ejecutando A1–A4 como recorrido básico. Una APK disponible no implica que todos los checks hayan pasado ni que la aplicación esté aceptada.

### Niveles y estado de ejecución (Samsung SM-S901B, Android 16)

- **Smoke:** `cargo run -p proyecta-android-scripts --bin android-e2e-smoke --locked -- --serial SERIAL_ADB --evidence-dir RUTA_FUERA_DEL_REPOSITORIO`. Requiere la canción sintética incorporada «Una luz en el camino», añadida desde la biblioteca vacía; no elimina datos. Comprueba biblioteca, apertura, transporte y navegación por foco accesible. En fallo guarda paso, captura y logcat filtrado al proceso en la carpeta indicada: puede contener datos privados, revísalos antes de compartir. No usa depuración de WebView.
- **Regresión:** A1–A4 según sus pasos siguientes; una ejecución parcial no aprueba el caso entero. Para A1–A3 usa exclusivamente archivos y canciones identificables de prueba.
- **Instalación/actualización:** A5, solo antes de distribuir cambios relevantes. Nunca borres datos como preparación habitual. La prueba de instalación limpia histórica fue expresamente autorizada; no repetirla por rutina.

| ID | Riesgo / prioridad | Modo | Resultado y evidencia | Limpieza |
| --- | --- | --- | --- | --- |
| A1 | pérdida offline / alta | manual | Aprobado en Samsung: archivos A/B, nota tras cierre y reinicio, edición offline, cancelación y JSON inválido | Conservar o borrar solo datos de prueba por acción explícita |
| A2 | tono por aparición / alta | manual | Aprobado con canción sintética de ejemplo: +1 y 0, transporte temporal +2 descartado al cambiar de aparición y tonos conservados tras reapertura; alineación observada en pantalla | Igual que A1 |
| A3 | pérdida en archivos/referencias / alta | manual | Aprobado en Samsung: cancelación, exportación JSON, reimportación sin duplicados y limpieza de referencias sintéticas | Eliminar solo archivos de prueba autorizados |
| A4 | uso móvil/accesibilidad / alta | manual | Parcial / no aprobado: teclado, Atrás, temas y presencia en horizontal observados; legibilidad ampliada y TalkBack pendientes | Restaurar cambios de ajustes hechos para la prueba |
| A5 | pérdida al actualizar / alta | manual | Aprobado en Samsung para los dos commits identificados abajo; ambos declaran versión 0.2.0 | No desinstalar |
| A6 | sincronización/conflictos / alta | manual | Bloqueado: sin base y credenciales aisladas ni segundo cliente verificados | No usar producción |
| A7 | acceso LAN / media | manual | Bloqueado: sin PC de prueba y enlace Escenario aislado verificados | No compartir el enlace |

Evidencia 2026-12-15: APK `114c383` (SHA-256 `57a3f50569be031d166213dca10bdfb4a6a819d4205410616f281235d66908f4`) en Samsung SM-S901B, Android 16. Smoke por foco: aprobado dos veces, incluida una tras reinstalar la misma APK con `adb install -r`; la canción de ejemplo persistió. Primer intento del script ejercitó el recorrido pero falló por codificación de consola al imprimir; se corrigió y ejecutó de nuevo completo. El smoke no ejecuta A1–A7 íntegros.

Evidencia A5 (2026-12-15): en Samsung SM-S901B, Android 16, se creó el repertorio sintético `E2E_Prueba_2026` con dos apariciones de «Una luz en el camino», primera +1 st y segunda original. Se instaló sin desinstalar la APK anterior de CI `b7354ab` (versión 0.2.0, SHA-256 de APK `31804e78c14c7fa249ef560706f4393d2d615d9a82302c354ca2b3aa5bf53129`), se abrió y se observaron ambas entradas y tonos; después se instaló encima la APK corregida `114c383` (versión 0.2.0, SHA-256 de APK indicado arriba), se cerró el proceso y se reabrió. Las dos referencias y tonos permanecieron visibles. Los certificados verificados por ambos jobs CI tienen SHA-256 `ec7beffe8f363dd048d0ae2a8d2980d35663d844d16884cf8107e143044e1128`; Android aceptó ambas instalaciones sin borrar datos. Es una actualización entre commits distintos con el mismo número de versión, no una prueba entre versionCodes distintos. La evidencia puntual de la interfaz se conserva fuera de Git en el directorio temporal de la sesión. Los datos sintéticos permanecen en el dispositivo.

Ejecución adicional A1/A3/A4 (2026-12-15, Samsung SM-S901B, Android 16): la APK `114c383` mostró deshabilitados los archivos `.cho` sintéticos en el selector; MediaStore los identificó como `application/octet-stream`. La corrección `a067840` añade ese MIME al filtro sin cambiar la validación Rust. En la APK corregida se seleccionaron e importaron `E2E Prueba A` y `E2E Prueba B`; A mostró original C, acordes y letra, y `Nota_E2E_persistente` permaneció tras cerrar y abrir el proceso. Se seleccionó JSON inválido y se observó error explícito; se canceló una exportación sin escribir archivo, se exportó JSON (una canción, sin repertorios ni token) y se reimportó sin duplicados. Se usó el teclado para editar la nota. **Evidencia posterior:** tras reiniciar el dispositivo se observaron A, B y la nota; en modo avión se editó y guardó la nota y se restauró la conectividad anterior. La cancelación del selector dejó intactas las canciones. En otra ejecución, tras el borrado de la app realizado por el usuario, se reimportaron A y B; se quitaron una de dos apariciones de A y luego B con confirmación, quedando una referencia a A. A1 y A3 aprobados con datos sintéticos. En A4 se observaron teclado, Atrás, ambos temas y la presencia de la app en horizontal; se restauraron ajustes de rotación y escala. La legibilidad con escala ampliada y TalkBack no se han evaluado íntegramente, por lo que A4 sigue parcial. La prueba de navegador con Rust/SQLite pasó tras la corrección; CI verificó y firmó la APK. Los archivos sintéticos quedan en `Download/Proyecta-E2E` del teléfono y la evidencia permanece fuera de Git.

Requisitos, acciones y resultados esperados concretos de cada ID figuran a continuación. Registrar fecha, APK, dispositivo y resultado por paso. Como siguiente paso opcional se puede evaluar un laboratorio remoto de dispositivos, sin añadir runners ni matrices permanentes antes de justificar recursos y privacidad.

### Preparación y registro

- Usa un teléfono Android ARM64 compatible, una instalación y canciones sintéticas de prueba. Anota modelo, Android/WebView, orientación, versión y commit de la APK, fecha y resultado de los checks. Para A5 se necesitan dos APK compatibles firmadas con el mismo certificado y una instalación anterior con datos de prueba. Para A6 se necesita una base Turso **aislada**, credenciales de prueba y, para conflictos, un segundo cliente; para A7, un PC de prueba en la misma red.
- No desinstales ni borres datos de una instalación importante: la exportación actual no incluye repertorios. Una firma distinta puede impedir actualizar; no resuelvas el error desinstalando una instalación con datos. No compartas tokens, enlaces de Escenario ni canciones personales en evidencias.
- Prepara dos archivos ChordPro sintéticos, por ejemplo `Prueba A` con `{title: Prueba A}`, `{key: C}` y `[C]Luz [G]de prueba`, y `Prueba B` con título distinto. Usa un archivo JSON inválido para probar rechazo. Conserva los archivos de prueba fuera de datos reales.
- Para cada caso registra **pasa / falla / bloqueado / no ejecutado**, pasos y resultado observado. Adjunta captura o registro sin secretos, versión, dispositivo y pasos reproducibles cuando falle. Un caso bloqueado o no ejecutado no cuenta como aprobado.

### Casos básicos

**A1 · Importación, edición y persistencia offline**

1. Sin conectar Turso, importa los dos archivos sintéticos desde **Canciones → Importar cancionero** mediante el selector Android. Abre `Prueba A` y comprueba título, letra y acordes.
2. Edita una nota, guarda, cierra la aplicación y vuelve a abrirla; después reinicia el teléfono y vuelve a abrirla.
3. **Esperado:** ambas canciones y la nota siguen presentes; acordes y letra permanecen alineados. Repite con modo avión activo: lectura y edición siguen disponibles.
4. Cancela el selector y prueba el JSON inválido. **Esperado:** no se añade ni modifica ninguna canción y se muestra un error para el archivo inválido.

**A2 · Original y canciones repetidas**

1. Crea un repertorio de prueba y añade `Prueba A` dos veces. Guarda y abre la primera aparición. Sube un semitono y guarda el tono en el repertorio; abre la segunda.
2. **Esperado:** la primera aparece en C# (+1), la segunda en C (0) y la tonalidad original de la canción sigue siendo C. Sube temporalmente la segunda a D sin guardar, sal y vuelve a abrirla: debe volver a C. Reabre la primera: debe conservar C#.
3. Reinicia la aplicación y verifica de nuevo ambos tonos. Comprueba letra y acordes visibles y alineados.

**A3 · Exportación, cancelación y referencias**

1. Exporta canciones a un archivo nuevo con el selector de Android. Cancela primero y verifica que no se alteró la biblioteca; después completa la exportación y vuelve a importar el archivo.
2. **Esperado:** las canciones ya existentes no se duplican; la exportación contiene canciones, no repertorios ni token. Compruébalo solo con datos sintéticos, sin publicar el archivo.
3. En el repertorio de prueba elimina una aparición de `Prueba A` y confirma que la otra permanece. Añade `Prueba B` al repertorio; elimina `Prueba B` mediante la confirmación correspondiente y verifica que no quedan referencias a ella. No ejecutes eliminaciones sobre datos reales.

**A4 · Interacción, accesibilidad e interrupciones**

1. Abre el editor, muestra el teclado, recorre los campos y guarda. Gira a horizontal y vuelve a vertical; prueba Atrás, desplazamiento y barras/gestos del sistema.
2. Repite con tamaño de texto Android ampliado, temas claro y oscuro y TalkBack activado; si hay tablet, repite en ella.
3. **Esperado:** campos, foco, acciones y contenido siguen accesibles y legibles, sin quedar tapados por teclado o barras; TalkBack identifica controles y estado. Al volver de otra aplicación o de bloquear/desbloquear, la app sigue utilizable y los datos guardados se conservan. Registra el comportamiento de borradores sin asumir que se guardan automáticamente.

### Casos condicionados

**A5 · Actualización compatible:** en una instalación anterior **de prueba**, crea canción y repertorio con dos apariciones y tonos distintos. Instala encima la nueva APK firmada con el mismo certificado, sin desinstalar. Abre y reinicia. **Esperado:** instalación aceptada y datos, referencias y tonos conservados. Si la firma no coincide o no se dispone de ambas versiones, marca bloqueado; la verificación de firma del workflow no sustituye este caso.

**A6 · Sincronización y conflictos:** únicamente con base y clientes aislados, conecta y descarga. Activa modo avión, edita una canción y verifica que queda pendiente y disponible tras cerrar y abrir. Recupera conectividad y usa **Sincronizar cambios**; verifica que el pendiente desaparece y el segundo cliente recibe el cambio, sin duplicados al volver a sincronizar. Después edita la misma canción sin conexión en ambos clientes, sincroniza y comprueba que se muestra un conflicto y se conserva la copia local hasta elegir explícitamente. Repite con datos de prueba separados para cada elección. Un token revocado o de solo lectura no debe producir éxito de escritura; no expongas credenciales en evidencias. No afirma cobertura de todos los fallos de red.

**A7 · LAN:** con PC y móvil de prueba en la misma Wi-Fi, usa el enlace de Escenario válido para importar canciones sintéticas. Comprueba que se añaden sin duplicar existentes. Apaga el servicio LAN o utiliza un enlace caducado o de control incorrecto: debe fallar sin cambiar la biblioteca. El cancionero ya guardado sigue disponible offline. Trata los enlaces como credenciales.

**Fundamento:** CT-MAT 2.1.7–2.1.8, 2.2–2.3 y 3.1.3–3.1.5 orienta interrupciones, permisos, conectividad, seguridad y usabilidad; CT-MAT 3.2 distingue niveles y entornos. CTAL-TAE 6.1 y 7.1 respalda registrar evidencia y verificar el entorno. CT-AI 1.1.1 y sus riesgos de modelos no se aplican por usar Codex: la app no es un sistema basado en IA.

## Riesgos y evidencia

La evidencia automatizada es regresión, no aceptación en dispositivo. Usar datos sintéticos y directorios temporales; nunca Turso de producción ni canciones personales. Registrar revisión, entorno, comando, resultado y defectos reproducibles. Una prueba intermitente se investiga y corrige; no ocultar fallos con reintentos indiscriminados ni considerarla verde sin evidencia.

| Riesgo / comportamiento esperado | Nivel y evidencia existente | Carencia |
| --- | --- | --- |
| Pérdida: conservar biblioteca y cola al reiniciar | SQLite: reapertura y rollback en `songbook-store` | Reinicio del proceso Android físico |
| Original y transposición; apariciones independientes | Smoke con puente Rust/SQLite: original y entradas repetidas | Comprobación visual y táctil en dispositivo |
| Guardados simultáneos y respuesta antigua | Smoke: doble envío; SQLite: acuse tardío y editor obsoleto | Carreras reales entre dispositivos |
| Cola, reintentos, idempotencia, conflicto explícito | SQLite: conflicto, acuse y reapertura; `turso-sync` local | Integración remota aislada y fallos de red reales |
| Importación/exportación y referencias | Smoke y reconciliación SQLite | Selector Android real |
| LAN y tokens: acceso restringido, secretos privados | Pruebas existentes y smoke de exportación sin token | Comprobación de red física y auditoría de logs |
| Actualización conserva datos y firma | Workflow verifica certificado de APK | Instalación sobre versión anterior en dispositivo; caché no es custodia durable |
| Teclado, accesibilidad, orientación y pantallas | Smoke comprueba tamaños, foco y desbordamiento en navegador | IME, TalkBack, rotación y tablet físicos |

Seleccionar particiones y límites para entradas y tamaños; tablas de decisión para conflictos y autorización; transiciones de estado para cola y reintentos. Aplicarlas donde revelen un riesgo nuevo, sin duplicar todos los casos en cada nivel. Simulación remota no acredita TLS ni Turso; integración local ejercita SQLite real; aceptación Android exige dispositivo y evidencia explícita.

## Fundamento y alcance ISTQB

- CT-MAT 1.6–1.8 y 3.2: estrategia por riesgos y niveles móviles; 4.2 y 5: entorno y automatización adecuados. Por ello el navegador no sustituye teclado, red ni actualización Android.
- CTAL-TAE 3.1, 4.3, 5.1 y 7.1: capas mantenibles, pruebas en pipeline y verificación de la automatización. Se reutilizan las suites y el puente existentes; no se añade otro framework ni un objetivo arbitrario de cobertura.
- CT-AI 1.1.1 y capítulos 4–7: los riesgos específicos de modelos y datos de aprendizaje no aplican a esta aplicación convencional. Usar Codex durante el desarrollo no la convierte en sistema de IA.
