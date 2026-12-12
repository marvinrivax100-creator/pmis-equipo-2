# pruebas esit

PMIS del Equipo 2 para campañas de marketing. La aplicación en `local/` extiende el código existente con los flujos descritos en los Sprint Review 3 a 5.

- Calendario editorial por mes, briefs y borradores editables, versiones, comentarios, revisiones y aprobaciones.
- Indicadores operativos por cliente, campaña, periodo y canal, calculados desde SQLite.
- Reportes manuales o programados con historial y descargas PDF, Excel y CSV.
- Alta, edición, desactivación y eliminación de usuarios. Recuperación mediante un enlace de un solo uso que emite y comparte el administrador.
- Responsables por campaña, con verificación de permisos del lado del servidor.
- Roles de sistema Administrador, Ejecutivo, Creativo, Analista y Gerente de proyecto. Una asignación en un proyecto registra una responsabilidad. El acceso general sigue los permisos de la cuenta.

Cada campaña funciona como un proyecto. Administrador, Ejecutivo y Analista pueden programar reportes diarios, semanales o mensuales. El reporte se genera por el periodo anterior y aparece en el historial. La fecha de generación sigue la hora de El Salvador. Si el servicio estuvo detenido, al volver procesa los reportes pendientes.

La recuperación se solicita desde el acceso al PMIS. El administrador revisa el aviso en **Equipo y roles** y comparte el enlace de recuperación con el titular de la cuenta por un canal privado. El enlace vence en una hora. Las integraciones publicitarias y el correo automático dependen de proveedores externos.

Para instalar y actualizar, consulta [despliegue](despliegue.md). Ejecuta `node tests/sprint5.mjs` y `node tests/acceptance.mjs` desde `local/` para comprobar flujos, permisos, recuperación, programación y persistencia en SQLite.

