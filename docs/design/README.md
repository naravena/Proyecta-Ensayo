# Referencias del rediseño

Se revisaron las 14 exportaciones PNG recibidas en [la carpeta real de referencias][ref]. La ruta prevista `docs/design/referencia/` no existe en el punto de partida; no se han movido ni duplicado los originales ni se ha tocado el README vacío que los acompaña. Hay doce capturas de 412 × 917, una de tablet de 1200 × 917 y una lámina de componentes de 4464 × 3686. Las capturas son referencias visuales, no especificaciones de datos, conectividad ni gestos.

| Exportación | Pantalla, panel o estados observados |
| --- | --- |
| 01 · Canciones | Buscador, filtros Todas/En repertorios, fila con tono y menú, importar/exportar, creación y navegación inferior. |
| 02 · Lector | Tono original, metadatos, transposición y restablecimiento, acordes visibles, tamaño de texto, notas y añadir a repertorio. |
| 03 · Editor | Edición de existente a pantalla completa, metadatos, ChordPro, notas y guardar/cancelar. |
| 04 · Repertorios | Selector, nombre/fecha, lista ordenada con repetición y tonos por aparición, asas y quitar. |
| 05 · Conectar | Estado sin conexión, configuración Turso, sincronización desactivada, desglose de pendientes y acceso al conflicto. Solo se ve el encabezado del bloque Wi-Fi. |
| 06 · Lector tablet · Oscuro | Barra lateral, lista de apariciones con selección, lector, tema oscuro y anterior/siguiente. |
| Acciones de canción | Hoja inferior con editar, añadir, exportar una canción, eliminar y cerrar. |
| Añadir a repertorio | Selección de repertorio existente y conmutador activo «Guardar este tono: Do♯ (+1 st)»; añade otra aparición. |
| Añadir canción original | Pese al nombre, también muestra el conmutador activo y «Añadir con Do♯»; no documenta el estado apagado. |
| Componentes · Proyecta Ensayo | Material 3 y objetivos táctiles de 48 dp; fila, estados local/sin conexión/conflicto, búsqueda con resultado, lector original/+1/−1 y acordes ocultos, editor nuevo/existente y hojas. Incluye confirmación de borrado y «Elección guardada». |
| Conflicto de sincronización | Contrasta tono, tempo y notas de las dos copias; indica si cambia letra/acordes; conservar local, usar Turso o decidir después. |
| Descarga por Wi-Fi | «Proyecta encontrado», dirección, recuento previo y descarga; promete revisión de duplicados. |
| Exportar canciones | Biblioteca a JSON o ChordPro; excluye repertorios. |
| Importar canciones | Selector para JSON/ChordPro y texto sobre revisión de títulos coincidentes. |

## Decisiones y huecos

- Usar las capturas claras de móvil, la tablet oscura y la lámina como base Material 3. No hay archivo fuente editable ni especificación de tokens, tipografía o breakpoints; documentar los valores elegidos al implementarlos, sin atribuirlos al diseño original.
- Faltan como referencias específicas móvil oscuro, tablet clara y tablet para el resto de destinos, móvil horizontal, teclado abierto, texto ampliado y barras del sistema reales. No bloquean el diagnóstico; derivar variantes y comprobarlas en la fase correspondiente.
- Faltan el estado «añadir en tono original» (corregir o sustituir la exportación duplicada), repertorio vacío o inexistente al añadir, sin coincidencias, errores de formulario/red/archivo, progreso y resultado parcial, duplicados reales, conflicto con borrado y bloque Wi-Fi completo para introducir el enlace. Mantener el comportamiento vigente donde la referencia no lo define.
- Los textos «Proyecta encontrado», «se enviarán cuando vuelvas» y «se revisan antes de reemplazar» no autorizan presumir descubrimiento, reintento automático de envíos ni reemplazo. Las decisiones de producto están separadas en el [plan](../REDISENO.md).

[ref]: ../../crates/docs/design/referencia/
