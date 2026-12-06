# Datos compartidos con Turso · decisión y trabajo pendiente

## Estado real

Proveedor elegido: Turso/libSQL. URL de desarrollo: `libsql://proyecta-dev-naravena.aws-eu-west-1.turso.io`. El esquema inicial y su proceso de aplicación están en [database/README.md](../database/README.md); requieren ejecutar el workflow manual con el token guardado como secreto. El estado de las migraciones remotas se confirma ejecutando ese workflow; las pruebas locales solo validan el esquema y el migrador.

La APK guarda canciones y repertorios en SQLite local y admite importación de canciones por archivo o LAN. Todavía no existen servidor, autenticación de equipo, conexión de la APK a Turso, sincronización entre dispositivos ni historial compartido. Este documento define la siguiente etapa; no describe funciones ya entregadas.

## Arquitectura prevista

- Turso mantiene la fuente de datos central del grupo.
- Una API en Rust autentica al usuario, comprueba el grupo y los permisos, valida las reglas compartidas y escribe en Turso. Las credenciales de Turso viven en el servidor.
- Proyecta de escritorio y Proyecta Ensayo conservan datos locales para ensayar y proyectar con el ordenador o Internet apagados. Envían operaciones pendientes a la API cuando tienen conexión y descargan cambios desde su último cursor confirmado.
- GitHub distribuye código y APK; no almacena la base de datos de trabajo. No se comparte el archivo SQLite por Drive: dos dispositivos pueden sobrescribirlo y perder información.

Separar el código en repositorios no resuelve la sincronización. Tampoco basta con conectar ambos clientes a una base de datos: hay que decidir quién puede editar y cómo preservar cambios simultáneos.

## Modelo que debe preservarse

| Registro | Información y comportamiento |
| --- | --- |
| Grupo y miembros | Identidad, pertenencia y permisos de lectura, edición y administración. No confiar en un group_id enviado por el cliente. |
| Canción y revisiones | UUID estable, letra/acordes, tono base, metadatos, versión del servidor y revisiones recuperables. |
| Reunión / ensayo | Fecha, tipo, nombre, estado planificado o realizado; distingue el ensayo del domingo. |
| Repertorio y elementos | Orden y UUID por aparición; una misma canción puede aparecer dos veces. Guardar el tono compartido absoluto del elemento. |
| Equipo de la reunión | Persona e instrumento o función; puede haber varios instrumentos y director. |
| Interpretación realizada | Referencia a la revisión cantada, tono, fecha y participantes; instantánea histórica que no cambia al editar la canción después. |
| Operaciones / cambios | ID idempotente, versión esperada, cursor del servidor y bajas conservadas hasta que los clientes las hayan recibido. |

Un transporte personal de lectura no debe cambiar el tono del grupo. En ensayo se necesita una acción explícita para guardar el tono acordado en el elemento del repertorio. Cambiarlo en una canción compartida no debe reescribir los tonos del historial. Avanzar diapositivas o proyectar varias veces tampoco equivale a varias interpretaciones realizadas.

## Conflictos y trabajo sin conexión

1. Cada operación lleva un UUID y la versión que se editó. La API la aplica una sola vez, dentro de una transacción.
2. Si el servidor conserva esa versión, acepta el cambio, incrementa la versión y registra el evento de descarga.
3. Si otro dispositivo editó antes el mismo registro, devuelve conflicto con ambas versiones. No sobrescribe la letra ni el tono acordado en silencio.
4. El cliente conserva la operación pendiente y permite elegir o combinar los valores. Las eliminaciones también se versionan; una edición atrasada no debe resucitar canciones borradas.
5. El cursor solo avanza después de guardar localmente toda la página descargada. El reloj del móvil no decide el orden de los cambios.

La documentación de [Turso Sync](https://docs.turso.tech/sync/usage) contempla push y pull, pero eso no sustituye los permisos del grupo ni las reglas de conflicto del producto. Antes de usar replicación directa habría que validar sus garantías en Windows y Android. Para la primera integración se plantea una API de operaciones sobre Turso y SQLite local.

## Cambios técnicos necesarios

El almacén local actual guarda todo el cancionero en un documento JSON transaccional. Es válido para esta primera APK, pero no basta para una sincronización por registro. Se necesita una migración versionada y con copia de seguridad hacia tablas normalizadas, cola local de operaciones, versiones, bajas y cursor. No debe vaciar ni reemplazar el cancionero actual.

Orden de implementación:

1. Contratos y migraciones de canciones con versiones; pruebas de migración desde la APK existente.
2. API Rust con autenticación, permisos de grupo, idempotencia y Turso mediante credenciales del servidor.
3. Cola local y descarga incremental de canciones en Android y escritorio; pruebas con dos dispositivos y cambios concurrentes.
4. Repertorios y tono acordado por aparición; mostrar estado pendiente y conflictos.
5. Reuniones, participantes e historial realizado, consultables desde ambas aplicaciones.

Para desplegar faltan aplicar las migraciones con el token de la base, alojamiento para la API y el método de acceso de los miembros. No introducir tokens de Turso en Git, JavaScript, APK ni configuración distribuida de Proyecta.
