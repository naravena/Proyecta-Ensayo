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
python scripts/android-startup-smoke.py --serial SERIAL_ADB
```

Con una APK de prueba instalada y dispositivo autorizado, fuerza el cierre solo de esta app y verifica tres aperturas en frío sin pulsar Reintentar. No borra almacenamiento. Inspecciona la interfaz visible y consulta logcat de nivel error del último proceso; ejecuta solo con datos de prueba y revisa los registros antes de compartirlos. No prueba reinicio completo del teléfono ni garantiza cobertura de todos los tiempos de arranque.

Evidencia 2026-12-15: Samsung SM-S901B, Android 16, APK de CI `114c383` instalada como actualización sobre la preview existente sin desinstalar ni borrar datos. La APK anterior reprodujo `state not managed` en el tercero de tres arranques; la corregida abrió la biblioteca en los tres, sin Reintentar. El registro del último proceso contenía un aviso de `ashmem` y no una caída fatal. La biblioteca utilizada estaba vacía: esto no acredita conservación de canciones o repertorios durante una actualización. Después se desinstaló la instalación de prueba y se reinstaló la misma APK corregida: la primera apertura y otros dos arranques en frío mostraron la biblioteca sin Reintentar. Esto verifica una instalación limpia en ese dispositivo, no garantiza el resultado en todos los dispositivos. A1–A7 permanecen pendientes.

## Aceptación E2E manual en Android físico

El smoke anterior se ejecuta en Chromium, no en el móvil. Los siguientes casos son **manuales** y están pendientes hasta registrar una ejecución; no se necesita compilar una APK para preparar el plan. Selecciona los pertinentes según el cambio, ejecutando A1–A4 como recorrido básico. Una APK disponible no implica que todos los checks hayan pasado ni que la aplicación esté aceptada.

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
