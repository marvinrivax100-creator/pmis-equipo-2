# Despliegue del PMIS

La aplicación de los sprints 1 y 2 está en `local/`. Incluye React, Node.js y SQLite. Ejecuta estos pasos desde esa carpeta.

## Prueba local

```sh
npm install
npm run build
npm start
```

Abre [http://localhost:3000](http://localhost:3000). Pulsa **Preparar cuenta de demostración** para usar datos ficticios. En Windows también puedes usar `INICIAR_NODE.bat` después de compilar.

## Servidor con Docker Compose y proxy HTTPS

1. Configura `PMIS_PUBLIC_ORIGIN=https://tu-dominio` en un archivo `.env` junto a `compose.yaml`. Usa el origen HTTPS que abrirán los usuarios.
2. Construye la imagen y crea el administrador desde una sesión del servidor con Bash. La contraseña se solicita de forma interactiva.

   ```bash
   docker compose build
   read -r -p 'Correo del administrador: ' pmis_admin_email
   read -r -s -p 'Contraseña del administrador: ' pmis_admin_password
   printf '\n'
   printf '%s\n' "$pmis_admin_password" |
     docker compose run --rm --no-deps -T pmis node server.mjs --init-admin "$pmis_admin_email"
   unset pmis_admin_password
   ```

   Requiere una contraseña de al menos 12 caracteres. Si ya existe un administrador activo, utiliza su cuenta. Si el volumen solo tenía la cuenta de demostración como administradora, el comando la desactiva y conserva los registros existentes.

3. Inicia la aplicación con `docker compose up -d`.
4. En el proxy HTTPS que corre en el host, apunta el dominio a `127.0.0.1:3000`. Compose escucha en esa dirección local. La app usa el origen público para validar las solicitudes y agrega `Secure` a la cookie de sesión.
5. Abre el dominio, inicia sesión, registra un cliente de prueba y confirma que se conserva después de `docker compose restart`.

SQLite se guarda en el volumen `pmis_data`. Conserva un respaldo antes de actualizar una instalación que ya tenga datos.

## Pruebas existentes

Desde `local/`, ejecuta `node tests/sprint2.mjs`, `node tests/roles.mjs` y `node tests/integration.mjs`. El flujo de GitHub Actions también tiene una comprobación del contenedor y la persistencia tras reiniciar.

