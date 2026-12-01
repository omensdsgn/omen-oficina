// OMEN: hablar con un agente del equipo. Cada uno es experto en su área y recuerda lo que hizo (memoria en el repo).
// La pregunta queda guardada en la oficina; el agente la responde en una sesión en la nube de Claude
// (al instante si está configurado el disparador de "OMEN · Consultas", si no en la próxima corrida).
// También sirve para pedir cambios en una etapa (por ejemplo, a Diseño sobre unas piezas) sin volver atrás.
import { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { useOffice } from '../store/useOffice';
import type { AgentId } from '../core/types';
import { PROFILES } from '../core/agents';
import { roleOf } from '../core/plugin/team';
import { useDictado } from '../core/voz';
import { AgentBadge } from './common';

type Msg = { id: string; de: 'matias' | 'agente'; texto: string; ts: number; respondida?: number };
const LIMA = '#A3D801';
export const EXPERTO: Record<string, string> = {
  direccion: 'Dirección del estudio: prioridades, planificación y revisión contra la marca',
  'ideas-copy': 'Redacción e ideas: copy en inglés y español, ganchos, storytelling y tono de marca',
  diseno: 'Diseño gráfico: composición, grilla, tipografía, color y piezas para redes',
  casos: 'Casos de estudio: cómo contar un proyecto, estructura y material necesario',
  publicacion: 'Publicación: formatos por red, calendario, hashtags y horarios',
  recepcion: 'Atención de consultas: respuestas a clientes y alcance para presupuestos',
  analista: 'Métricas y estrategia: qué funcionó, qué probar y por qué',
};
const hora = (ts: number) => new Date(ts).toLocaleString('es-AR', { weekday: 'short', hour: '2-digit', minute: '2-digit' });

export function Charla({ id }: { id: AgentId }) {
  const rol = roleOf(id);
  const p = PROFILES[id];
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [texto, setTexto] = useState('');
  const [aviso, setAviso] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const lista = useRef<HTMLDivElement>(null);
  const { dictar, escuchando, disponible } = useDictado((t) => setTexto((x) => (x ? `${x} ${t}` : t)));

  const cargar = useCallback(() => {
    fetch(`/api/charla?agente=${encodeURIComponent(rol)}`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((j) => j && setMsgs(j.mensajes)).catch(() => {});
  }, [rol]);
  useEffect(() => { cargar(); const t = setInterval(cargar, 8000); return () => clearInterval(t); }, [cargar]);
  useEffect(() => { lista.current?.scrollTo({ top: 1e6, behavior: 'smooth' }); }, [msgs.length]);

  const enviar = async () => {
    const t = texto.trim();
    if (!t) return;
    setEnviando(true);
    try {
      const r = await fetch('/api/charla', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ agente: rol, texto: t }) });
      const j = r.ok ? await r.json() : null;
      if (j) setTexto('');
      setAviso(!j ? 'No se pudo enviar. Probá de nuevo.' : j.lanzado ? `${p.name} ya lo está viendo: la respuesta llega en 1 o 2 minutos.` : `Anotado: ${p.name} te responde en la próxima corrida del equipo.`);
      cargar();
    } finally { setEnviando(false); }
  };
  const esperando = msgs.some((m) => m.de === 'matias' && !m.respondida);

  return (
    <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 16 }}
      className="pointer-events-auto fixed bottom-4 left-1/2 z-50 flex max-h-[78vh] w-[min(560px,94vw)] -translate-x-1/2 flex-col rounded-2xl border border-white/10 bg-[#171715]/96 text-[#fafaf8] shadow-2xl backdrop-blur">
      <div className="flex items-center gap-3 border-b border-white/10 p-3">
        <AgentBadge id={id} size={40} />
        <div className="min-w-0 flex-1">
          <div className="text-[15px] font-bold">{p.name} <span className="font-normal text-white/55">· {p.role}</span></div>
          <div className="truncate text-[12px] text-white/55">{EXPERTO[rol] ?? 'Integrante del equipo'}</div>
        </div>
        <button type="button" onClick={() => useOffice.getState().openChat(null)} className="rounded-full px-2.5 py-1 text-[18px] text-white/60 hover:text-white">✕</button>
      </div>
      <div ref={lista} className="scroll-thin flex min-h-[160px] flex-1 flex-col gap-2 overflow-y-auto p-3">
        {!msgs.length && <p className="text-[13px] text-white/50">Preguntale lo que quieras de su área, o pedile un cambio ("achicá el título de la placa 2", "probá otro gancho"). Recuerda lo que hizo antes.</p>}
        {msgs.map((m) => (
          <div key={m.id} className={`max-w-[85%] rounded-2xl px-3 py-2 text-[13.5px] leading-snug ${m.de === 'matias' ? 'self-end text-[#171715]' : 'self-start bg-white/[0.07]'}`} style={m.de === 'matias' ? { background: LIMA } : undefined}>
            <div className="whitespace-pre-line">{m.texto}</div>
            <div className={`mt-1 text-[10.5px] ${m.de === 'matias' ? 'text-[#171715]/60' : 'text-white/40'}`}>{hora(m.ts)}{m.de === 'matias' && !m.respondida ? ' · esperando respuesta' : ''}</div>
          </div>
        ))}
        {esperando && <div className="self-start text-[12px] text-white/45">{p.name} está con tu mensaje…</div>}
      </div>
      <div className="border-t border-white/10 p-3">
        <div className="flex gap-2">
          <textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={2} placeholder={`Escribile a ${p.name}…`}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); enviar(); } }}
            className="min-w-0 flex-1 resize-none rounded-xl border border-white/15 bg-black/30 px-3 py-2 text-[14px] outline-none focus:border-[#A3D801]" />
          {disponible && <button type="button" onClick={dictar} title="Dictar" className={`shrink-0 rounded-xl border px-3 text-[18px] ${escuchando ? 'animate-pulse border-[#A3D801]' : 'border-white/20'}`}>🎤</button>}
          <button type="button" disabled={!texto.trim() || enviando} onClick={enviar} className="shrink-0 rounded-xl px-4 text-[14px] font-bold text-[#171715] disabled:opacity-40" style={{ background: LIMA }}>Enviar</button>
        </div>
        {aviso && <p className="mt-1.5 text-[12px] text-white/60">{aviso}</p>}
      </div>
    </motion.div>
  );
}
