# Proyecta Ensayo

## Objetivo
Completa el cambio solicitado con una solución mantenible y comprobaciones proporcionales al riesgo. Reutiliza el código existente y sigue sus convenciones.

## Arquitectura
- Android con Tauri 2 y Rust. Reglas musicales en `lumenstage-core`, persistencia en `crates/songbook-store`, sincronización en `crates/turso-sync`, adaptadores en `src-tauri` e interfaz modular en `web`.
- El núcleo procede de `naravena/proyecta`, fijado a un SHA completo en el Cargo.toml raíz. Todos sus consumidores heredan la dependencia del workspace; no copies su código. Valida cambios del pin y conserva Cargo.lock.
- Bun instala dependencias JS con bun.lock; Node ejecuta las herramientas que lo requieren. Cargo y Gradle compilan Android.

## Integridad
- Conserva datos, contratos, identificadores y firma de actualización. Canciones y repertorios deben funcionar offline; la cola y los conflictos se resuelven en Rust.
- Distingue el transporte temporal del lector, el de cada aparición del repertorio y la tonalidad original.
- No incluyas credenciales, claves de firma, compilaciones ni proyectos Android generados en Git o la APK. El JWT de Turso se introduce en ejecución: mantenlo privado y fuera de estado público, registros y exportaciones.
- Conserva autorización, validación de entradas, restricciones LAN y confirmaciones destructivas. Usa datos aislados para probar escrituras.
- Preserva Material 3, temas, adaptación móvil/tablet, accesibilidad y alineación de acordes cuando afectes la interfaz.

## Trabajo y validación
- Lee solo contexto pertinente. Busca rutas o símbolos antes de volcar archivos; conserva errores completos y accede al original si un resumen no basta.
- Elige el procedimiento según el problema. Evita abstracciones anticipadas, delegación obligatoria, auditorías repetidas y reintentos sin evidencia nueva.
- Consulta [TESTING.md](docs/TESTING.md) para seleccionar comprobaciones. No unifiques las suites libsql/core y rusqlite: enlazan motores SQLite distintos.
- Ejecuta las validaciones pertinentes sobre el resultado final; repítelas si cambia lo comprobado o hay fallos sin resolver. No debilites pruebas ni ocultes errores para ahorrar tokens.
- Generar la APK corresponde al usuario salvo petición expresa. Conserva los controles CI y la verificación de firma; su caché no es una copia duradera.

## Continuidad
Actualiza solo documentación afectada y resume resultado, validación y limitaciones reales. El plan histórico está en [REDISENO.md](docs/REDISENO.md); consulta únicamente la sección relevante. Las opciones de herramientas y medición están en [AGENT_WORKFLOW.md](docs/AGENT_WORKFLOW.md), no son requisitos de arranque.

- Usa ramas temporales y PR pequeños hacia `main`; consulta [CONTRIBUTING.md](CONTRIBUTING.md). Integrar no implica publicar.
