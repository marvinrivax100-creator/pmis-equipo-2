# Tablero de seguimiento del Sprint 2

PMIS Equipo 2. Período: 19 de octubre al 1 de noviembre de 2026.
Responsable: Equipo 2.

| Completado | Evidencia |
| --- | --- |
| Ejecutar y aprobar los 28 casos negativos. | evidence/sprint2/results.json |
| Cerrar S2-DEF-01: validar fechas de campañas. | N-21: HTTP 400 sin inserción. |
| Cerrar S2-DEF-02: validar fechas de contenidos. | N-25: HTTP 400 sin inserción. |
| Completar creación, edición, asignación y eliminación de roles personalizados. | R-01 a R-13 en roles.json. |
| Aplicar y revocar permisos en sesiones existentes. | R-06 a R-09. |
| Validar días del calendario y años bisiestos. | F-01 de la batería complementaria. |
| Reejecutar las ocho pruebas del Sprint 1. | evidence/results.json |
| Construir e iniciar Docker y conservar datos tras reiniciar. | GitHub Actions 41377031505: success. |

Resultado final: 28 de 28 pruebas negativas, 14 de 14 comprobaciones complementarias y ocho de ocho pruebas de regresión aprobadas.
Defectos registrados: dos cerrados; ninguno abierto en esta batería.

[Verificación Docker](https://github.com/marvinrivax100-creator/pmis-equipo-2/actions/runs/41377031505)

## Siguiente sprint

- Integración de contenidos, briefs y flujo creativo, según el Plan de Pruebas.
- Revisión de asignaciones de responsabilidades por proyecto.
- Mantener las baterías como regresión y recoger observaciones del docente.

## Reproducir

Con Node 24, desde local:

```
node tests/sprint2.mjs
node tests/roles.mjs
node tests/integration.mjs
```

La ejecución inicial con dos fallos se conserva en evidence/sprint2/antes_correccion. La versión corregida corresponde al commit 5e114b8. El informe y las pruebas se refieren al alcance del Sprint 2.
