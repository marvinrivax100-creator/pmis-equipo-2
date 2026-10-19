# PMIS · Equipo 2
Aplicación de gestión de campañas y operación de una agencia. React 19, TypeScript, Vinext y almacenamiento Cloudflare D1 (SQLite).

## Funciones
- Inicio y cierre de sesión; cookie HttpOnly, Secure y SameSite=Strict, vigencia de 8 horas.
- Contraseñas PBKDF2-SHA256 con sal individual y 100 000 iteraciones.
- Cuatro roles comprobados en servidor: Administrador, Ejecutivo, Creativo y Analista.
- Clientes; creación, edición y eliminación de campañas con validaciones.
- Contenido por campaña, control de duplicados y aprobación según rol.
- Usuarios: alta, cambio de rol, desactivación y revocación inmediata del acceso.
- Panel con indicadores operativos derivados de los registros, historial y exportación CSV.
- Interfaz en español y diseño adaptable a móviles.

## Acceso de demostración
En la pantalla de acceso, pulsa Preparar cuenta de demostración y después Ingresar al sistema.
Correo: admin@pmis.test
Contraseña: Pmis2026!
Es una cuenta pública de demostración dentro de un sitio privado. Utiliza únicamente datos ficticios.

## Reproducir pruebas
Node 24. Ejecutar `node tests/integration.mjs` desde la raíz. No requiere instalar dependencias para estas pruebas.
Se usa el MISMO lib/service.mjs de la ruta de la aplicación, un servidor HTTP y SQLite con las migraciones del proyecto. Las pruebas no sustituyen una comprobación de navegador ni evalúan el almacenamiento D1 remoto. La base en memoria se elimina al finalizar.
Resultados: evidence/results.json. Ocho casos con datos y resultados.

## Desarrollo
Instala dependencias con pnpm install. `pnpm dev` usa el runtime del proyecto. Configura el enlace D1 DB y aplica las migraciones drizzle antes de utilizarlo. La publicación de Sites aplica las migraciones en el entorno alojado. `pnpm build` construye la aplicación.

## Alcance y pendientes
MVP académico desarrollado para esta entrega. Los roles son un catálogo fijo; no existe editor de permisos personalizados. No incluye asignación de usuarios a proyectos, recuperación de contraseña, métricas de plataformas publicitarias ni envío automático de reportes. Los indicadores son operativos, no KPIs de publicidad. No se realizó auditoría de seguridad o carga ni comprobación visual automatizada en navegador. El frontend no ha sido validado mediante interacción de navegador en esta sesión.
