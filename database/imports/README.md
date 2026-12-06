# Carga inicial puntual sin CLI ni WSL

El workflow [Proyecta · Cargar canciones iniciales](https://github.com/naravena/Proyecta-Ensayo/actions/workflows/turso-import.yml) carga el cancionero inicial de 87 canciones en `proyecta-dev`. No requiere instalar nada en el ordenador ni en el móvil.

## Ejecutar

1. El secreto `TURSO_AUTH_TOKEN` de lectura/escritura ya utilizado para inicializar las tablas debe seguir configurado en el repositorio.
2. En [Settings → Secrets and variables → Actions](https://github.com/naravena/Proyecta-Ensayo/settings/secrets/actions), crea un **Repository secret** llamado `PROYECTA_IMPORT_KEY`. Como valor, pega el contenido completo del archivo privado `Clave-Carga-Proyecta.txt` entregado por separado: una clave Base64 de 44 caracteres. No incluyas comillas ni el nombre del archivo.
3. En **Actions → Proyecta · Cargar canciones iniciales**, pulsa **Run workflow → main → Run workflow**.
4. Comprueba que termine en verde. El último paso mostrará el total de canciones activas de la base; en una base inicialmente vacía serán 87. No imprime letras, títulos, token ni clave.

La carga conserva canciones existentes y puede repetirse sin duplicarlas. Usa el único grupo activo o crea `Proyecta` si la base no tiene ninguno. Si hay varios grupos activos o el esquema inicial no coincide, se detiene. El SQL utiliza una única sentencia para todas las escrituras persistentes: un fallo revierte la carga completa. El archivo SQL y su conversión al modelo `Song` han sido comprobados con el núcleo Rust y libSQL local.

Después de comprobar la carga puedes eliminar el secreto `PROYECTA_IMPORT_KEY`. Consérvalo únicamente si quieres repetir esa operación. El token de Turso nunca se incluye en el cancionero ni en la APK.

## Privacidad y estado

`proyecta-inicial.enc.json` contiene el SQL comprimido y cifrado con AES-256-GCM y una clave aleatoria de 256 bits. La clave se entrega de forma privada, fuera de Git; se guarda como secreto de Actions. GitHub solo contiene el archivo cifrado. Los registros muestran el resultado agregado, sin publicar letras ni datos del cancionero. No subas el JSON original, el SQL sin cifrar ni la clave a este repositorio público.

El patrón de archivo cifrado más secreto independiente está documentado por [GitHub para secretos grandes](https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/use-secrets#storing-large-secrets). El descifrado autenticado rechaza claves incorrectas y archivos manipulados. El workflow solo escribe durante una ejecución manual de `main` y se serializa con las migraciones de esta misma base.

Esta operación carga únicamente los datos iniciales. No crea cuentas de usuarios, repertorios ni historial de interpretaciones. No activa todavía la API o la sincronización de Android/escritorio; al implementar esa API habrá que incluir este cancionero en la descarga inicial completa o generar su feed inicial antes de usar cursores incrementales.

## Comprobaciones automáticas

`npm test` en `tools/turso` verifica el esquema, descifrado, rechazo de claves erróneas y manipulación, límite de descompresión y ejecución en libSQL con datos de prueba. El cancionero real permanece cifrado durante esas pruebas y se abre únicamente en el paso de importación manual que recibe los secretos.
