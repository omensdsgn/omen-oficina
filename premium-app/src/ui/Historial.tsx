// OMEN: historial del equipo. Resúmenes de cada corrida, tus decisiones y pedidos, las charlas con cada agente
// y la actividad (quién trabajó en qué). Todo sale de lo que guarda la oficina en la nube.
import { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { useOmen } from '../core/omen';

type Resumen = { texto: string; ts: number };
type Decision = { id: string; decision: string; nota?: string; ts: number; aplicada: number };
type Msg = { id: string; agente: string; de: 'matias' | 'agente'; texto: string; ts: number };
type Evento = { id: number; ts: number; hook: string; tool?: string; agent_type?: string; subagent_type?: string; description?: string };

const LIMA = '#A3D801';
const NOMBRE: Record<string, string> = {
  direccion: 'Dirección', 'ideas-copy': 'Ideas y copy', diseno: 'Diseño', casos: 'Casos',
  publicacion: 'Publicación', recepcion: 'Recepción', analista: 'Analista',
};
const nombre = (r?: string) => (r ? NOMBRE[r] ?? r : 'Dirección');
const DECISION: Record<string, [string, string]> = {
  aprobar: ['✓ Aprobaste', LIMA], cambios: ['✎ Pediste cambios', '#ffc83d'], descartar: ['✕ Descartaste', '#ff5a5f'], pedido: ['➜ Pediste', '#4cc9f0'],
};
const dia = (ts: number) => new Date(ts).toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' });
const hora = (ts: number) => new Date(ts).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false });

/** agrupa por día, el más nuevo arriba */
function porDia<T extends { ts: number }>(lista: T[]) {
  const g = new Map<string, T[]>();
  for (const x of [...lista].sort((a, b) => b.ts - a.ts)) {
    const k = dia(x.ts);
    if (!g.has(k)) g.set(k, []);
    g.get(k)!.push(x);
  }
  return [...g.entries()];
}

/** cuenta un evento de los hooks en palabras; null = no vale la pena mostrarlo */
function contar(e: Evento): string | null {
  if (e.hook === 'SessionStart') return 'Arrancó una corrida del equipo';
  if (e.hook === 'Stop') return 'Terminó la corrida';
  if (e.hook === 'PreToolUse' && (e.tool === 'Task' || e.tool === 'Agent') && e.subagent_type)
    return `Dirección le pasó a ${nombre(e.subagent_type)}: ${e.description ?? 'un trabajo'}`;
  if (e.hook === 'SubagentStop' && e.agent_type) return `${nombre(e.agent_type)} terminó su parte`;
  return null;
}

const TABS = [
  { id: 'resumenes', label: 'Resúmenes' },
  { id: 'decisiones', label: 'Tus decisiones' },
  { id: 'charlas', label: 'Charlas' },
  { id: 'actividad', label: 'Actividad' },
] as const;

export function Historial() {
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('resumenes');
  const [resumenes, setResumenes] = useState<Resumen[]>([]);
  const [decisiones, setDecisiones] = useState<Decision[]>([]);
  const [charlas, setCharlas] = useState<Msg[]>([]);
  const [eventos, setEventos] = useState<Evento[]>([]);
  const [agente, setAgente] = useState<string>('todos');
  const [cargando, setCargando] = useState(true);
  const cerrar = () => useOmen.getState().verHistorial(false);

  useEffect(() => {
    const j = (u: string) => fetch(u, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    Promise.all([j('/api/bandeja'), j('/api/charla'), j('/api/historial')]).then(([b, c, h]) => {
      if (b) { setResumenes(b.resumenes ?? []); setDecisiones(b.decisiones ?? []); }
      if (c) setCharlas(c.mensajes ?? []);
      if (h) setEventos(h.eventos ?? []);
      setCargando(false);
    });
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') cerrar(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const actividad = useMemo(() => eventos.filter((e) => e.ts > 1e12).map((e) => ({ ...e, texto: contar(e) })).filter((e) => e.texto) as (Evento & { texto: string })[], [eventos]);
  const conQuien = useMemo(() => [...new Set(charlas.map((m) => m.agente))], [charlas]);
  const charlasVer = agente === 'todos' ? charlas : charlas.filter((m) => m.agente === agente);

  const vacio = (t: string) => <p className="py-8 text-center text-[13px] text-white/45">{cargando ? 'Cargando…' : t}</p>;
  const Dia = ({ k }: { k: string }) => <div className="sticky top-0 z-10 bg-[#171715] py-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-white/45">{k}</div>;

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={cerrar}
      className="pointer-events-auto fixed inset-0 z-[60] flex items-center justify-center bg-black/55 p-3 backdrop-blur-sm">
      <motion.div initial={{ y: 16 }} animate={{ y: 0 }} onClick={(e) => e.stopPropagation()}
        className="flex h-[84vh] w-[min(860px,96vw)] flex-col rounded-2xl border border-white/10 bg-[#171715] text-[#fafaf8] shadow-2xl">
        <div className="flex items-center gap-3 border-b border-white/10 px-4 py-3">
          <h2 className="text-[17px] font-bold">Historial del equipo</h2>
          <button type="button" onClick={cerrar} className="ml-auto rounded-full px-2.5 py-1 text-[18px] text-white/60 hover:text-white" title="Cerrar (Esc)">✕</button>
        </div>
        <div className="flex flex-wrap gap-1.5 border-b border-white/10 px-4 py-2">
          {TABS.map((t) => (
            <button key={t.id} type="button" onClick={() => setTab(t.id)}
              className={`rounded-full px-3.5 py-1.5 text-[13px] font-semibold ${tab === t.id ? 'text-[#171715]' : 'text-white/70 hover:bg-white/8'}`}
              style={tab === t.id ? { background: LIMA } : undefined}>{t.label}</button>
          ))}
        </div>

        <div className="scroll-thin min-h-0 flex-1 overflow-y-auto px-4 pb-4">
          {tab === 'resumenes' && (resumenes.length ? porDia(resumenes).map(([k, l]) => (
            <div key={k}><Dia k={k} />
              {l.map((r) => (
                <div key={r.ts} className="mb-2 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5">
                  <div className="mb-1 text-[11px] text-white/45">{hora(r.ts)}</div>
                  <div className="whitespace-pre-line text-[13.5px] leading-relaxed">{r.texto}</div>
                </div>
              ))}
            </div>
          )) : vacio('Todavía no hay resúmenes. Aparecen después de cada corrida del equipo.'))}

          {tab === 'decisiones' && (decisiones.length ? porDia(decisiones).map(([k, l]) => (
            <div key={k}><Dia k={k} />
              {l.map((d) => {
                const [et, color] = DECISION[d.decision] ?? [d.decision, '#fafaf8'];
                const sobre = d.decision === 'pedido' ? '' : d.id.replace(/^.*\//, '').replace(/\.md$/, '');
                return (
                  <div key={d.id + d.ts} className="mb-2 flex gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5">
                    <div className="w-12 shrink-0 text-[11px] text-white/45">{hora(d.ts)}</div>
                    <div className="min-w-0 flex-1 text-[13.5px]">
                      <span className="font-bold" style={{ color }}>{et}</span>{sobre && <span className="text-white/70"> · {sobre}</span>}
                      {d.nota && <div className="mt-0.5 text-white/80">“{d.nota}”</div>}
                    </div>
                    <span className="shrink-0 self-start rounded-full border border-white/15 px-2 py-0.5 text-[10.5px] text-white/60">{d.aplicada ? 'aplicada' : 'en espera'}</span>
                  </div>
                );
              })}
            </div>
          )) : vacio('Todavía no tomaste decisiones desde la oficina.'))}

          {tab === 'charlas' && (
            <>
              {conQuien.length > 0 && (
                <div className="flex flex-wrap gap-1.5 py-2">
                  {['todos', ...conQuien].map((a) => (
                    <button key={a} type="button" onClick={() => setAgente(a)}
                      className={`rounded-full border px-3 py-1 text-[12px] ${agente === a ? 'border-[#A3D801] text-[#A3D801]' : 'border-white/15 text-white/70'}`}>
                      {a === 'todos' ? 'Todos' : nombre(a)}
                    </button>
                  ))}
                </div>
              )}
              {charlasVer.length ? porDia(charlasVer).map(([k, l]) => (
                <div key={k}><Dia k={k} />
                  {[...l].reverse().map((m) => (
                    <div key={m.id} className={`mb-1.5 flex ${m.de === 'matias' ? 'justify-end' : ''}`}>
                      <div className={`max-w-[80%] rounded-2xl px-3 py-2 text-[13.5px] leading-snug ${m.de === 'matias' ? 'text-[#171715]' : 'bg-white/[0.07]'}`} style={m.de === 'matias' ? { background: LIMA } : undefined}>
                        <div className={`mb-0.5 text-[10.5px] font-semibold ${m.de === 'matias' ? 'text-[#171715]/60' : 'text-white/45'}`}>
                          {m.de === 'matias' ? `Vos → ${nombre(m.agente)}` : nombre(m.agente)} · {hora(m.ts)}
                        </div>
                        <div className="whitespace-pre-line">{m.texto}</div>
                      </div>
                    </div>
                  ))}
                </div>
              )) : vacio('Todavía no hablaste con ningún agente. Tocá uno y elegí “Hablar”.')}
            </>
          )}

          {tab === 'actividad' && (actividad.length ? porDia(actividad).map(([k, l]) => (
            <div key={k}><Dia k={k} />
              {l.map((e) => (
                <div key={e.id} className="flex gap-3 border-b border-white/[0.06] py-1.5 text-[13px]">
                  <span className="w-12 shrink-0 text-[11px] text-white/45">{hora(e.ts)}</span>
                  <span className="min-w-0 flex-1 text-white/85">{e.texto}</span>
                </div>
              ))}
            </div>
          )) : vacio('Todavía no hay actividad guardada.'))}
        </div>
      </motion.div>
    </motion.div>
  );
}
