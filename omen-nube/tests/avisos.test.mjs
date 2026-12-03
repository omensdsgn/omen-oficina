// Avisos de briefs recibidos: llegan desde omen-brief por el enlace interno (entrypoint Avisos),
// se ven en "Espera tu decisión" hasta que Matías toca "Listo" y el equipo los puede leer con su clave.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ctxFalso } from './cloudflare-falso.mjs';
const { default: worker, Sala, Avisos } = await import('../src/index.js');

function entorno() {
  const env = { INGEST_KEY_NUBE: 'clave-nube', ASSETS: { fetch: async () => new Response('archivo') } };
  const sala = new Sala(ctxFalso(), env);
  env.SALA = { idFromName: () => 'oficina', get: () => sala };
  return { env, sala, avisos: new Avisos({}, env) };
}
const pedir = (sala, ruta, cuerpo) => sala.fetch(new Request(`https://oficina.omenstu.com${ruta}`, cuerpo ? { method: 'POST', body: JSON.stringify(cuerpo) } : {}));
const bandeja = async (sala) => (await pedir(sala, '/api/bandeja')).json();
const brief = (extra = {}) => ({ id: 'BR-2026-001', cliente: 'Café Ñandú', servicios: ['Identidad visual', 'Animación'], contacto: 'Ana · WhatsApp: 351 555', resumen: 'Sobre tu marca\n¿Cómo se llama? Café Ñandú', link: 'https://brief.omenstu.com/admin/#BR-2026-001', enviado: 1796260000000, ...extra });

test('un brief recibido aparece en la bandeja con sus datos', async () => {
  const { sala, avisos } = entorno();
  assert.deepEqual((await bandeja(sala)).avisos, []);
  assert.deepEqual(await avisos.briefRecibido(brief()), { ok: true });
  const [a] = (await bandeja(sala)).avisos;
  assert.equal(a.id, 'brief:BR-2026-001'); assert.equal(a.tipo, 'brief');
  assert.equal(a.cliente, 'Café Ñandú'); assert.deepEqual(a.servicios, ['Identidad visual', 'Animación']);
  assert.equal(a.link, 'https://brief.omenstu.com/admin/#BR-2026-001'); assert.match(a.resumen, /Café Ñandú/);
});

test('si el cliente lo reenvía (después de reabrirlo) queda un solo aviso, actualizado', async () => {
  const { sala, avisos } = entorno();
  await avisos.briefRecibido(brief());
  await pedir(sala, '/api/bandeja/aviso', { id: 'brief:BR-2026-001' });
  await avisos.briefRecibido(brief({ resumen: 'versión 2' }));
  const lista = (await bandeja(sala)).avisos;
  assert.equal(lista.length, 1); assert.equal(lista[0].resumen, 'versión 2');
});

test('"Listo" lo saca de la bandeja; dos briefs distintos no se pisan', async () => {
  const { sala, avisos } = entorno();
  await avisos.briefRecibido(brief());
  await avisos.briefRecibido(brief({ id: 'BR-2026-002', cliente: 'Estudio Sauri', link: 'https://brief.omenstu.com/admin/#BR-2026-002' }));
  assert.equal((await bandeja(sala)).avisos.length, 2);
  assert.equal((await pedir(sala, '/api/bandeja/aviso', { id: 'brief:BR-2026-001' })).status, 200);
  assert.deepEqual((await bandeja(sala)).avisos.map(a => a.cliente), ['Estudio Sauri']);
  assert.equal((await pedir(sala, '/api/bandeja/aviso', {})).status, 400);
});

test('cuando el equipo publica su bandeja, los avisos de briefs no se borran', async () => {
  const { sala, avisos } = entorno();
  await avisos.briefRecibido(brief());
  await pedir(sala, '/api/ingest/bandeja', { items: [{ id: 'idea-1', titulo: 'Idea' }], resumen: 'Hoy' });
  const d = await bandeja(sala);
  assert.equal(d.bandeja.items.length, 1); assert.equal(d.avisos.length, 1);
});

test('el equipo lee los briefs recientes con su clave; sin clave no', async () => {
  const { env, avisos } = entorno();
  await avisos.briefRecibido(brief());
  const sin = await worker.fetch(new Request('https://oficina.omenstu.com/api/ingest/avisos'), env);
  assert.equal(sin.status, 401);
  const con = await worker.fetch(new Request('https://oficina.omenstu.com/api/ingest/avisos', { headers: { 'x-omen-clave': 'clave-nube' } }), env);
  const { avisos: lista } = await con.json();
  assert.equal(lista[0].cliente, 'Café Ñandú');
});

test('la bandeja sigue cerrada sin el login de Access', async () => {
  const { env, avisos } = entorno();
  await avisos.briefRecibido(brief());
  assert.equal((await worker.fetch(new Request('https://oficina.omenstu.com/api/bandeja'), env)).status, 403);
});

test('datos raros se limpian: link que no es https, textos largos, servicios que no son lista', async () => {
  const { sala, avisos } = entorno();
  await avisos.briefRecibido(brief({ link: 'javascript:alert(1)', cliente: 'x'.repeat(500), servicios: 'no', resumen: 'r'.repeat(9000) }));
  const [a] = (await bandeja(sala)).avisos;
  assert.equal(a.link, null); assert.equal(a.cliente.length, 200);
  assert.deepEqual(a.servicios, []); assert.equal(a.resumen.length, 4000);
  assert.deepEqual(await avisos.briefRecibido({}), { ok: false, error: 'Falta el id' });
});
