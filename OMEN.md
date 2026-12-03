# OMEN.STUDIO · oficina 3D

Fork de [GENERAL009/Agent-Office](https://github.com/GENERAL009/Agent-Office) con los cambios de OMEN:

- **En la nube** (`oficina.omenstu.com`): `premium-app/src/core/plugin/PluginAdapter.ts` lee los eventos por WebSocket (`/api/ws`) cuando no corre en localhost.
- **Celular**: `premium-app/src/core/lite.ts` (modo liviano y paneles en pantalla propia con el botón "☰ Paneles").
- **Entorno**: `premium-app/src/scene/City.tsx`, un piso alto de una torre con baranda de vidrio, terrazas de madera y ciudad de noche (en lugar de bosque y patio de servicio).
- **`omen-nube/`**: el Worker de Cloudflare, el puente de la PC y `publicar.ps1`.

**Los modelos de Synty no se suben nunca a este repo** (licencia). `publicar.ps1` los copia desde `%USERPROFILE%\.agent-office\premium\models` al publicar.

Compilar la oficina: `cd premium-app && npm ci && npx vite build --outDir ../omen-nube/public/premium --emptyOutDir`.

## Avisos de briefs (`brief.omenstu.com`)
- Cuando un cliente envía su brief, el Worker `omen-brief` llama a `Avisos.briefRecibido()` de este Worker por un *service binding* (sin URL pública ni claves).
- El aviso se guarda en el Durable Object (tabla `avisos`) y aparece en "Espera tu decisión" hasta tocar **Listo** (`POST /api/bandeja/aviso`).
- El equipo puede leer los últimos con su clave: `GET /api/ingest/avisos`.
- Pruebas del Worker: `cd omen-nube && npm test`.
- Orden al publicar: primero esta oficina (para que exista `Avisos`), después `omen-brief`.
