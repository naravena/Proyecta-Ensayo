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
