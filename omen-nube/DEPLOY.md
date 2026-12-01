# OMEN.STUDIO · Publicar la oficina 3D en la nube

Instrucciones para Claude Code en la PC de Matías. Esta carpeta la preparó Claude (sesión del proyecto OMEN.STUDIO en claude.ai) y ya está probada de punta a punta.

## Qué hay acá
- `src/index.js`: Worker `omen-oficina`. Sirve la oficina premium en `oficina.omenstu.com/premium/` y los modelos en `/models/`, recibe eventos en `POST /api/ingest` (clave `x-omen-clave`) y los reparte por WebSocket (`/api/ws`) con un Durable Object SQLite (plan gratis).
- `public/premium/`: la oficina premium de Agent Office compilada, con un único cambio: en la nube lee los eventos por WebSocket en lugar de `/events`.
- `public/models/`: **no viene en la carpeta**. `publicar.ps1` lo copia desde `%USERPROFILE%\.agent-office\premium\models`. Los modelos de Synty no se suben a ningún repositorio (licencia).
- `puente/puente.mjs`: escucha la oficina local (`127.0.0.1:4777/events`), recorta los eventos (nada de contenidos de archivos, rutas cortas) y los manda en lotes a la nube. No modifica el plugin.
- `publicar.ps1`: hace todo el proceso.

## Qué hacer
1. En PowerShell, dentro de esta carpeta:
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\publicar.ps1
   ```
2. Si wrangler pide iniciar sesión, se abre el navegador: **Matías toca "Allow"**. No escribas contraseñas ni pegues tokens.
3. Al final tiene que decir "Puente corriendo" y mostrar en el registro `Esperando que arranque la oficina local…` o `Conectado a la oficina local`.
4. Contale a Matías el resultado (o el error exacto si algo falló) para que lo pase al chat de claude.ai.

## Reglas
- No borres ni modifiques nada fuera de esta carpeta, salvo el acceso directo `OMEN puente oficina.vbs` en la carpeta Inicio de Windows (lo crea el script).
- No muestres el contenido de `puente/puente.json` (tiene la clave del puente).
- No crees un enlace `trycloudflare` ni expongas el puerto 4777.
- Si `wrangler deploy` falla por el dominio personalizado (por ejemplo, porque la zona `omenstu.com` está en otra cuenta), no lo cambies por `workers.dev`: avisá el error.

## Después
- La oficina responde "Acceso restringido" hasta que se configure Cloudflare Access para `oficina.omenstu.com` (con bypass solo para `/api/ingest`) y se carguen `ACCESS_TEAM` y `ACCESS_AUD` en el Worker. Eso lo hace Claude desde Chrome.
- Para actualizar la oficina más adelante, se vuelve a correr `publicar.ps1`.
