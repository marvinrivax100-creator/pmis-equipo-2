# pruebas esit

PMIS del Equipo 2 para campañas de marketing. La aplicación en `local/` extiende el código existente con los flujos descritos en los Sprint Review 3 a 5.

- Calendario editorial por mes, briefs, versiones, comentarios, revisiones y aprobaciones.
- Indicadores operativos por cliente, campaña y periodo, calculados desde SQLite.
- Reportes generados con los filtros seleccionados, historial y descargas PDF, Excel y CSV.
- Responsables por campaña, con verificación de permisos del lado del servidor.
- Roles de sistema Administrador, Ejecutivo, Creativo, Analista y Gerente de proyecto. Una asignación en un proyecto registra una responsabilidad. El acceso general sigue los permisos de la cuenta.

Cada campaña funciona como un proyecto. Los reportes se generan al solicitarlos. Esta versión no consulta plataformas de publicidad ni envía reportes programados. Los datos de ejemplo están disponibles al ejecutar el modo local.

Para instalar y actualizar, consulta [despliegue](despliegue.md). Ejecuta `node tests/sprint5.mjs` desde `local/` para comprobar los flujos nuevos contra SQLite, incluidos permisos y persistencia al reiniciar.

