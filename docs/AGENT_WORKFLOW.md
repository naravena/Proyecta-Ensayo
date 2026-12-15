# Uso eficiente de Codex

Documento de consulta para ajustar el entorno del agente. No es una lista obligatoria de pasos ni debe cargarse íntegro en cada tarea.

## Organización adoptada

- AGENTS.md contiene contexto estable y límites de integridad.
- TESTING.md agrupa comandos y criterios de selección de pruebas.
- REDISENO.md conserva el progreso y la evidencia histórica; no se reescribe para cada tarea.
- Los workflows y los manifiestos son la fuente de verdad de herramientas/versiones.

El objetivo es reducir lecturas, generación y comprobaciones repetidas manteniendo la calidad. Menos texto de instrucciones no garantiza por sí solo menos consumo total: una omisión puede provocar reintentos.

## Herramientas opcionales

Revisadas las fuentes de sus autores; ninguna se instala, se convierte en dependencia ni se activa automáticamente con este cambio.

| Opción | Uso posible | Decisión actual |
| --- | --- | --- |
| rg, Git, comandos Cargo/Bun/Node existentes | Localizar el contexto pertinente, obtener diffs y verificar cambios | Base suficiente; evitar salidas masivas |
| Caveman | Respuestas breves y reducción de contexto; su distribución también ofrece proxy, hooks y selección automática de modelo | No activar el conjunto por defecto. Identificar componente y versión antes de probarlo |
| Ponytail | Favorecer reutilización y cambios pequeños | Sus principios útiles ya están en AGENTS.md; evitar duplicar reglas persistentes |
| Otros MCP, skills o revisores | Capacidad concreta que las herramientas actuales no cubren | Incorporar solo por necesidad demostrada |

Las funciones de proxy o selección de modelo pueden cambiar la ruta de las solicitudes y el comportamiento del agente. No son equivalentes a una instrucción de concisión. Esta revisión no audita su implementación ni modifica credenciales, configuración global o extensiones de VS Code.

No transformar instrucciones en imágenes, comprimir código/diffs ni recortar errores como política general. Si se ensaya una reducción de salidas, el original debe seguir disponible y recuperarse ante ambigüedad.

## Cómo evaluar una incorporación

En una evaluación deliberada, compara tareas representativas y equivalentes con el mismo modelo, esfuerzo y entorno. Varía una sola herramienta o configuración cada vez y registra:
- tokens de entrada, salida y caché que exponga el cliente;
- tiempo, llamadas y reintentos;
- cumplimiento y fallos de las pruebas/criterios;
- tamaño y claridad del cambio.

No evalúes por longitud de respuesta solamente. Rechaza ahorros que degraden corrección, seguridad, accesibilidad, mantenibilidad o finalización. Los porcentajes publicados por terceros no son una medida de este repositorio ni garantizan ahorro en Codex o en una suscripción. No hay un porcentaje medido para este cambio.

Las verificaciones finales siguen siendo necesarias; evita revisiones ceremoniales tras cada llamada. La delegación no es obligatoria y su utilidad depende del contexto que cada tarea necesita. Respeta las restricciones del cliente utilizado.

## Fuentes

- [Unhobbling agent harnesses](https://claude.dev/blog/unhobbling-agent-harnesses/): retirar estructura redundante, mantener objetivos y comprobaciones útiles. Sus ejemplos estudian Claude; esta adaptación a Codex es una decisión de ingeniería, no un resultado experimental equivalente.
- [Instrucciones AGENTS.md de Codex](https://learn.chatgpt.com/docs/agent-configuration/agents-md): reglas persistentes y alcance de instrucciones. Iniciar una sesión nueva tras integrar cambios para cargar la guía actualizada.
- [Caveman](https://github.com/JuliusBrussee/caveman): capacidades y cifras declaradas por su autor.
- [Ponytail](https://github.com/DietrichGebert/ponytail): reglas y mecanismos del proyecto.
