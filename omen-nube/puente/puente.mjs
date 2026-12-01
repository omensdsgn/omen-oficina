#!/usr/bin/env node
// OMEN.STUDIO · Puente PC → nube
// Escucha la oficina local de Agent Office (http://127.0.0.1:4777/events) y reenvía cada evento,
// recortado, a https://oficina.omenstu.com/api/ingest. No toca el plugin: si el plugin se actualiza, el puente sigue igual.
// Sin dependencias (Node 18+). Configuración en puente.json (url y clave), junto a este archivo.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const CONFIG = JSON.parse(fs.readFileSync(process.env.OMEN_PUENTE_CONFIG || path.join(AQUI, 'puente.json'), 'utf8').replace(/^\uFEFF/, ''));
const DESTINO = `${CONFIG.url.replace(/\/$/, '')}/api/ingest`;
const CLAVE = CONFIG.clave;
const LOCAL_FIJO = process.env.OMEN_LOCAL || CONFIG.local || null; // para pruebas; normalmente se busca solo
const ESTADO = path.join(os.tmpdir(), 'agent-office', 'server.json');
const PUERTOS = Array.from({ length: 14 }, (_, i) => 4777 + i);
const CADA_MS = 1000; // se junta un lote por segundo como máximo
const COLA_MAX = 600;

const log = (...a) => console.log(new Date().toLocaleTimeString('es-AR'), ...a);

// ---------- Recorte: solo viaja lo que la oficina usa (nada de contenidos de archivos) ----------
const corto = (s, n) => { if (s == null) return undefined; const t = String(s).replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t; };
const sinRuta = (p) => (p == null ? undefined : String(p).replace(/\\/g, '/').split('/').slice(-2).join('/'));

export function recortar(ev) {
  if (!ev || typeof ev.hook !== 'string') return null;
  const out = { hook: ev.hook };
  for (const k of ['tool', 'agent_type', 'tool_use_id', 'async', 'severity', 'level', 'name', 'state', 'agent', 'id', 'ts', 'project']) {
    if (ev[k] !== undefined) out[k] = typeof ev[k] === 'string' ? corto(ev[k], 120) : ev[k];
  }
  if (ev.prompt !== undefined) out.prompt = corto(ev.prompt, 200);
  if (ev.text !== undefined) out.text = corto(ev.text, 200);
  if (ev.error !== undefined) out.error = corto(String(ev.error).split('\n').find((l) => l.trim()) ?? '', 160);
  if (ev.input && typeof ev.input === 'object') {
    const i = ev.input, o = {};
    if (i.file_path) o.file_path = sinRuta(i.file_path);
    if (i.command) o.command = corto(i.command, 80);
    if (i.pattern) o.pattern = corto(i.pattern, 40);
    if (i.url) o.url = corto(i.url, 60);
    if (i.description) o.description = corto(i.description, 90);
    if (i.prompt) o.prompt = corto(i.prompt, 90);
    if (i.subagent_type) o.subagent_type = corto(i.subagent_type, 60);
    out.input = o;
  }
  if (Array.isArray(ev.team)) out.team = ev.team;
  if (ev.severity && typeof ev.severity === 'object') out.severity = ev.severity;
  if (ev.hook === 'Snapshot') {
    if (Array.isArray(ev.services)) out.services = ev.services.slice(0, 30).map(recortar).filter(Boolean);
    if (Array.isArray(ev.logs)) out.logs = ev.logs.slice(-20).map(recortar).filter(Boolean);
  }
  return out;
}

// ---------- Envío a la nube, en lotes ----------
let cola = [];
let enviando = false;
let fallos = 0;

async function enviar() {
  if (enviando || !cola.length) return;
  enviando = true;
  const lote = cola.slice(0, 200);
  try {
    const r = await fetch(DESTINO, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-omen-clave': CLAVE },
      body: JSON.stringify(lote),
      signal: AbortSignal.timeout(10_000),
    });
    if (r.status === 401) { log('La nube rechazó la clave (401). Revisá puente.json y el secreto INGEST_KEY.'); }
    if (!r.ok && r.status !== 401) throw new Error(`HTTP ${r.status}`);
    cola = cola.slice(lote.length);
    if (fallos) log('Nube de nuevo en línea.');
    fallos = 0;
  } catch (e) {
    if (fallos++ === 0) log(`No llego a la nube (${e.message}). Guardo los eventos y reintento.`);
  } finally {
    enviando = false;
  }
}
setInterval(enviar, CADA_MS);

function encolar(ev) {
  const r = recortar(ev);
  if (!r) return;
  // un Snapshot nuevo reemplaza al anterior que todavía no salió
  if (r.hook === 'Snapshot') cola = cola.filter((e) => e.hook !== 'Snapshot');
  cola.push(r);
  if (cola.length > COLA_MAX) {
    const snap = cola.find((e) => e.hook === 'Snapshot');
    cola = [snap, ...cola.filter((e) => e !== snap).slice(-COLA_MAX + 1)].filter(Boolean);
  }
}

// ---------- Oficina local ----------
async function sano(base) {
  try {
    const r = await fetch(`${base}/health`, { signal: AbortSignal.timeout(500) });
    const j = await r.json();
    return j && j.name === 'agent-office';
  } catch { return false; }
}

async function buscarLocal() {
  if (LOCAL_FIJO) return (await sano(LOCAL_FIJO)) ? LOCAL_FIJO : null;
  const candidatos = [];
  try { candidatos.push(...(JSON.parse(fs.readFileSync(ESTADO, 'utf8')).urls ?? [])); } catch { /* todavía no arrancó */ }
  for (const p of PUERTOS) candidatos.push(`http://127.0.0.1:${p}`);
  for (const b of [...new Set(candidatos)]) if (await sano(b)) return b;
  return null;
}

async function escuchar(base) {
  const ctrl = new AbortController();
  const r = await fetch(`${base}/events`, { headers: { accept: 'text/event-stream' }, signal: ctrl.signal });
  if (!r.ok || !r.body) throw new Error(`HTTP ${r.status}`);
  log(`Conectado a la oficina local (${base}). Reenviando a ${CONFIG.url}`);
  const dec = new TextDecoder();
  let buf = '';
  // si en 45 s no llega nada (el servidor manda un ping cada 15 s) se reconecta
  let vivo = Date.now();
  const guardia = setInterval(() => { if (Date.now() - vivo > 45_000) ctrl.abort(); }, 5000);
  try {
    for await (const trozo of r.body) {
      vivo = Date.now();
      buf += dec.decode(trozo, { stream: true });
      let corte;
      while ((corte = buf.indexOf('\n\n')) >= 0) {
        const bloque = buf.slice(0, corte);
        buf = buf.slice(corte + 2);
        const data = bloque.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trimStart()).join('\n');
        if (!data) continue;
        try {
          const j = JSON.parse(data);
          for (const ev of Array.isArray(j) ? j : [j]) encolar(ev);
        } catch { /* bloque roto */ }
      }
    }
  } finally {
    clearInterval(guardia);
  }
}

let avisado = false;
async function bucle() {
  for (;;) {
    const base = await buscarLocal();
    if (!base) {
      if (!avisado) { log('Esperando que arranque la oficina local (se abre con Claude Code)…'); avisado = true; }
      await new Promise((r) => setTimeout(r, 5000));
      continue;
    }
    avisado = false;
    try { await escuchar(base); } catch (e) { log(`Se cortó la oficina local (${e.message}).`); }
    await new Promise((r) => setTimeout(r, 2000));
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  if (!CLAVE || !CONFIG.url) { console.error('Falta url o clave en puente.json'); process.exit(1); }
  bucle();
}
