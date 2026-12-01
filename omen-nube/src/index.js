// OMEN.STUDIO · Oficina en la nube
// - POST /api/ingest  el puente de la PC manda lotes de eventos (clave en el encabezado x-omen-clave)
// - GET  /api/ws      WebSocket en tiempo real para la oficina 3D (y el tablero de tarjetas más adelante)
// - GET  /api/team    el equipo actual (último Snapshot/Team)
// - GET  /api/historial?desde=<id>  últimos eventos guardados
// - todo lo demás: la oficina premium (/premium/) y los modelos (/models/), detrás de Cloudflare Access
import { DurableObject } from 'cloudflare:workers';

const MAX_BODY = 512_000;
const MAX_EVENTOS = 3000;

export class Sala extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS eventos (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, hook TEXT NOT NULL, data TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS estado (k TEXT PRIMARY KEY, v TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS decisiones (id TEXT PRIMARY KEY, decision TEXT NOT NULL, nota TEXT, ts INTEGER NOT NULL, aplicada INTEGER NOT NULL DEFAULT 0);
    `);
    // los "ping" del navegador se contestan sin despertar al objeto
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  snapshot() {
    const row = this.ctx.storage.sql.exec(`SELECT v FROM estado WHERE k = 'snapshot'`).toArray()[0];
    return row ? JSON.parse(row.v) : null;
  }

  leer(k, def) {
    const row = this.ctx.storage.sql.exec(`SELECT v FROM estado WHERE k = ?`, k).toArray()[0];
    return row ? JSON.parse(row.v) : def;
  }
  guardar(k, v) { this.ctx.storage.sql.exec(`INSERT OR REPLACE INTO estado (k, v) VALUES (?, ?)`, k, JSON.stringify(v)); }
  avisar(ev) {
    const msg = JSON.stringify([ev]);
    for (const ws of this.ctx.getWebSockets()) { try { ws.send(msg); } catch { /* cerrada */ } }
  }
  decisiones(soloPendientes) {
    return this.ctx.storage.sql.exec(`SELECT id, decision, nota, ts, aplicada FROM decisiones ${soloPendientes ? 'WHERE aplicada = 0' : ''} ORDER BY ts`).toArray();
  }

  async fetch(req) {
    const url = new URL(req.url);

    // ---- Bandeja: lo que espera la decisión de Matías (lo publica el equipo; persiste hasta que decide) ----
    if (url.pathname === '/api/bandeja' && req.method === 'GET') {
      return Response.json({ bandeja: this.leer('bandeja', { items: [], ts: null }), resumenes: this.leer('resumenes', []), decisiones: this.decisiones(false) });
    }
    if (url.pathname === '/api/bandeja/decision' && req.method === 'POST') {
      const { id, decision, nota } = await req.json();
      if (!id || !['aprobar', 'cambios', 'descartar'].includes(decision)) return new Response('Decisión inválida', { status: 400 });
      this.ctx.storage.sql.exec(`INSERT OR REPLACE INTO decisiones (id, decision, nota, ts, aplicada) VALUES (?, ?, ?, ?, 0)`, String(id).slice(0, 200), decision, nota ? String(nota).slice(0, 1000) : null, Date.now());
      this.avisar({ hook: 'Decision', id, decision, ts: Date.now() });
      return Response.json({ ok: true });
    }
    if (url.pathname === '/api/bandeja/pedido' && req.method === 'POST') {
      const { texto } = await req.json();
      const t = String(texto || '').trim().slice(0, 2000);
      if (!t) return new Response('Pedido vacío', { status: 400 });
      const id = `pedido:${Date.now()}`;
      this.ctx.storage.sql.exec(`INSERT INTO decisiones (id, decision, nota, ts, aplicada) VALUES (?, 'pedido', ?, ?, 0)`, id, t, Date.now());
      this.avisar({ hook: 'Pedido', id, ts: Date.now() });
      return Response.json({ ok: true, id });
    }

    // ---- Lado del equipo (con la clave, por /api/ingest/...) ----
    if (url.pathname === '/api/ingest/decisiones' && req.method === 'GET') {
      return Response.json({ decisiones: this.decisiones(true) });
    }
    if (url.pathname === '/api/ingest/decisiones/aplicadas' && req.method === 'POST') {
      const { ids } = await req.json();
      for (const id of Array.isArray(ids) ? ids : []) this.ctx.storage.sql.exec(`UPDATE decisiones SET aplicada = 1 WHERE id = ?`, String(id));
      return Response.json({ ok: true });
    }
    if (url.pathname === '/api/ingest/bandeja' && req.method === 'POST') {
      const { items, resumen } = await req.json();
      const ts = Date.now();
      if (Array.isArray(items)) this.guardar('bandeja', { items: items.slice(0, 50), ts });
      if (resumen) this.guardar('resumenes', [{ texto: String(resumen).slice(0, 2000), ts }, ...this.leer('resumenes', [])].slice(0, 30));
      this.avisar({ hook: 'Bandeja', ts });
      return Response.json({ ok: true });
    }

    if (url.pathname === '/api/ws') {
      if (req.headers.get('upgrade') !== 'websocket') return new Response('Se esperaba un WebSocket', { status: 426 });
      const [cliente, servidor] = Object.values(new WebSocketPair());
      this.ctx.acceptWebSocket(servidor);
      const snap = this.snapshot();
      if (snap) servidor.send(JSON.stringify(snap));
      return new Response(null, { status: 101, webSocket: cliente });
    }

    if (url.pathname === '/api/team') {
      const snap = this.snapshot();
      return Response.json({ team: snap?.team ?? [], project: snap?.project ?? null, recibido: snap?.ts ?? null });
    }

    if (url.pathname === '/api/historial') {
      const desde = Number(url.searchParams.get('desde') || 0);
      const filas = this.ctx.storage.sql
        .exec(`SELECT id, ts, data FROM eventos WHERE id > ? ORDER BY id DESC LIMIT 300`, desde)
        .toArray()
        .reverse()
        .map((f) => ({ id: f.id, ts: f.ts, ...JSON.parse(f.data) }));
      return Response.json({ eventos: filas });
    }

    if (url.pathname === '/api/ingest' && req.method === 'POST') {
      const lote = await req.json();
      const eventos = (Array.isArray(lote) ? lote : [lote]).filter((e) => e && typeof e.hook === 'string');
      if (!eventos.length) return new Response(null, { status: 204 });
      const ahora = Date.now();
      const sql = this.ctx.storage.sql;
      for (const ev of eventos) {
        ev.ts ??= ahora;
        if (ev.hook === 'Snapshot') {
          sql.exec(`INSERT OR REPLACE INTO estado (k, v) VALUES ('snapshot', ?)`, JSON.stringify(ev));
          continue;
        }
        if (ev.hook === 'Team' && Array.isArray(ev.team)) {
          const snap = this.snapshot() ?? { hook: 'Snapshot' };
          snap.team = ev.team;
          sql.exec(`INSERT OR REPLACE INTO estado (k, v) VALUES ('snapshot', ?)`, JSON.stringify(snap));
        }
        sql.exec(`INSERT INTO eventos (ts, hook, data) VALUES (?, ?, ?)`, ev.ts, ev.hook, JSON.stringify(ev));
      }
      sql.exec(`DELETE FROM eventos WHERE id <= (SELECT MAX(id) FROM eventos) - ?`, MAX_EVENTOS);
      const msg = JSON.stringify(eventos);
      for (const ws of this.ctx.getWebSockets()) {
        try { ws.send(msg); } catch { /* conexión cerrada */ }
      }
      return new Response(null, { status: 204 });
    }

    return new Response('No encontrado', { status: 404 });
  }

  webSocketMessage() { /* el navegador solo escucha */ }
  webSocketClose(ws, code) { try { ws.close(code, 'chau'); } catch { /* ya cerrado */ } }
  webSocketError(ws) { try { ws.close(1011, 'error'); } catch { /* ya cerrado */ } }
}

// ---------- Seguridad ----------

function igualSeguro(a, b) {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  if (x.length !== y.length) return false;
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i];
  return d === 0;
}

const b64url = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
let jwks = null, jwksAt = 0;

// Verifica la firma del token de Cloudflare Access. Mientras ACCESS_TEAM y ACCESS_AUD no estén
// cargados, no entra nadie (salvo el puente): así la oficina nunca queda abierta por error.
async function accesoValido(req, env) {
  const token = req.headers.get('cf-access-jwt-assertion');
  if (!token || !env.ACCESS_TEAM || !env.ACCESS_AUD) return false;
  try {
    const [h, p, s] = token.split('.');
    const head = JSON.parse(new TextDecoder().decode(b64url(h)));
    const body = JSON.parse(new TextDecoder().decode(b64url(p)));
    const iss = `https://${env.ACCESS_TEAM}.cloudflareaccess.com`;
    const aud = Array.isArray(body.aud) ? body.aud : [body.aud];
    if (body.iss !== iss || !aud.includes(env.ACCESS_AUD) || body.exp * 1000 < Date.now()) return false;
    if (!jwks || Date.now() - jwksAt > 3600_000) {
      jwks = (await fetch(`${iss}/cdn-cgi/access/certs`).then((r) => r.json())).keys;
      jwksAt = Date.now();
    }
    const jwk = jwks.find((k) => k.kid === head.kid);
    if (!jwk) return false;
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    return await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64url(s), new TextEncoder().encode(`${h}.${p}`));
  } catch {
    return false;
  }
}

// ---------- Entrada ----------

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const sala = env.SALA.get(env.SALA.idFromName('oficina'));

    // el puente de la PC: no pasa por Access (bypass solo para esta ruta), entra con la clave
    if (url.pathname === '/api/ingest' || url.pathname.startsWith('/api/ingest/')) {
      if (url.pathname === '/api/ingest' && req.method !== 'POST') return new Response('Solo POST', { status: 405 });
      // dos claves: la del puente de la PC (INGEST_KEY) y la de los agentes en la nube (INGEST_KEY_NUBE)
      const clave = req.headers.get('x-omen-clave') || '';
      const valida = [env.INGEST_KEY, env.INGEST_KEY_NUBE].some((k) => k && igualSeguro(clave, k));
      if (!valida) return new Response('Clave incorrecta', { status: 401 });
      if (Number(req.headers.get('content-length') || 0) > MAX_BODY) return new Response('Lote demasiado grande', { status: 413 });
      return sala.fetch(req);
    }

    // el ícono y el manifiesto, sin login: el iPhone los pide sin la sesión de Access (no exponen datos)
    if (url.pathname.startsWith('/premium/icons/') || url.pathname === '/premium/manifest.webmanifest') return env.ASSETS.fetch(req);

    // todo lo demás solo con sesión de Access
    if (!(await accesoValido(req, env))) return new Response('Acceso restringido', { status: 403 });

    if (url.pathname === '/api/bandeja/pedido' && req.method === 'POST') {
      const res = await sala.fetch(req);
      if (!res.ok) return res;
      const { id } = await res.json();
      // si Matías configuró el disparador de la tarea (RUTINA_URL + RUTINA_TOKEN), el equipo arranca ya
      let lanzado = false, sesion = null;
      if (env.RUTINA_URL && env.RUTINA_TOKEN) {
        const r = await fetch(env.RUTINA_URL, {
          method: 'POST',
          headers: { authorization: `Bearer ${env.RUTINA_TOKEN}`, 'anthropic-version': '2026-10-21', 'content-type': 'application/json' },
          body: JSON.stringify({ text: 'Matías hizo un pedido desde la oficina. Cumplilo primero (lo trae `node herramientas/oficina.mjs decisiones`), después seguí la rutina.' }),
        }).catch(() => null);
        if (r && r.ok) { lanzado = true; sesion = (await r.json().catch(() => ({}))).claude_code_session_url ?? null; }
      }
      return Response.json({ ok: true, id, lanzado, sesion });
    }
    if (url.pathname.startsWith('/api/')) return sala.fetch(req);
    if (url.pathname === '/' || url.pathname === '/premium') return Response.redirect(`${url.origin}/premium/`, 302);

    let res = await env.ASSETS.fetch(req);
    // la oficina es una sola página: cualquier ruta de /premium/ sin archivo abre index.html
    if (res.status === 404 && url.pathname.startsWith('/premium/')) res = await env.ASSETS.fetch(new Request(`${url.origin}/premium/index.html`, req));
    res = new Response(res.body, res);
    res.headers.set('cache-control', url.pathname.startsWith('/models/') || url.pathname.startsWith('/premium/assets/') ? 'private, max-age=604800' : 'private, no-cache');
    res.headers.set('x-robots-tag', 'noindex');
    return res;
  },
};
