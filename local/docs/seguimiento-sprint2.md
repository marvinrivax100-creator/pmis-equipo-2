# Tablero de seguimiento del Sprint 2

PMIS Equipo 2. Período: 19 de octubre al 1 de noviembre de 2026.
Responsable del seguimiento: Equipo 2.

| Pendiente | En revisión | Completado |
| --- | --- | --- |
| S2-DEF-01: validar fechas de calendario al registrar campañas. | Aceptación de historias y observaciones del docente. | Batería negativa: 28 de 28 casos ejecutados. |
| S2-DEF-02: validar fechas de calendario al registrar contenidos. | | CP-04: contraseña incorrecta, HTTP 401. |
| HU-08: crear y editar roles personalizados. | | CP-05: contenido duplicado, HTTP 400 sin inserción. |
| Comprobar arranque y persistencia con Docker Desktop. | | CP-06: rol Analista sin permiso administrativo, HTTP 403. |
| | | Matriz, respuestas HTTP, conteos SQLite y registro de defectos. |

Resultado de la batería: 26 pruebas aprobadas y 2 fallidas (92,86 % de aprobación).
Los defectos de fechas siguen abiertos; no se declara que el producto esté terminado.

## Evidencias

- [Resultados de los 28 casos](../evidence/sprint2/results.json)
- [Matriz de casos](../evidence/sprint2/casos.csv)
- [Registro de defectos](../evidence/sprint2/defectos.csv)
- [Salida de ejecución](../evidence/sprint2/ejecucion.txt)
- [Script de pruebas](../tests/sprint2.mjs)

Para reproducir con Node 24, situarse en la carpeta local y ejecutar `node tests/sprint2.mjs`.
La batería utiliza SQLite en memoria y no modifica los registros de la aplicación.

Próxima revisión propuesta: Sprint 3, del 2 al 15 de noviembre de 2026.
