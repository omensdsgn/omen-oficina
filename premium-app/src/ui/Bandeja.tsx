// OMEN: "Espera tu decisión". Lo que dejó el equipo (ideas, piezas, consultas) queda acá hasta que Matías decide,
// aunque no esté conectado cuando corren los agentes. La decisión se guarda en la oficina y el equipo la aplica
// en su próxima corrida. Solo existe en la nube (oficina.omenstu.com).
import { useCallback, useEffect, useState } from 'react';

type Item = { id: string; titulo: string; tipo?: string; red?: string; resumen?: string; necesita?: string; archivo?: string };
type Decision = { id: string; decision: 'aprobar' | 'cambios' | 'descartar'; nota?: string | null; ts: number; aplicada: number };
type Datos = { bandeja: { items: Item[]; ts: number | null }; resumenes: { texto: string; ts: number }[]; decisiones: Decision[] };

const EN_NUBE = (() => { try { return !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) || new URLSearchParams(location.search).has('cloud'); } catch { return false; } })();
const LIMA = '#A3D801';
const hora = (ts: number) => new Date(ts).toLocaleString('es-AR', { weekday: 'short', hour: '2-digit', minute: '2-digit' });
const ETIQUETA: Record<Decision['decision'], string> = { aprobar: 'Aprobada', cambios: 'Cambios pedidos', descartar: 'Descartada' };

export function Bandeja({ fill = false }: { fill?: boolean }) {
  const [datos, setDatos] = useState<Datos | null>(null);
  const [abierta, setAbierta] = useState(true);
  const [nota, setNota] = useState<Record<string, string>>({});
  const [editando, setEditando] = useState<string | null>(null);
  const [enviando, setEnviando] = useState<string | null>(null);

  const cargar = useCallback(() => {
    fetch('/api/bandeja', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((d) => d && setDatos(d)).catch(() => {});
  }, []);
  useEffect(() => {
    if (!EN_NUBE) return;
    cargar();
    const t = setInterval(cargar, 30000);
    const foco = () => cargar();
    window.addEventListener('focus', foco);
    return () => { clearInterval(t); window.removeEventListener('focus', foco); };
  }, [cargar]);

  if (!EN_NUBE) return null;

  const decidir = async (id: string, decision: Decision['decision']) => {
    setEnviando(id);
    try {
      await fetch('/api/bandeja/decision', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id, decision, nota: decision === 'cambios' ? nota[id] || '' : null }) });
      setEditando((e) => (e === id ? null : e));
      cargar();
    } finally { setEnviando(null); }
  };

  const items = datos?.bandeja.items ?? [];
  const dec = new Map((datos?.decisiones ?? []).map((d) => [d.id, d]));
  const pendientes = items.filter((i) => !dec.has(i.id)).length;
  const resumen = datos?.resumenes?.[0];

  return (
    <div className={`pointer-events-auto rounded-2xl border border-white/10 bg-[#171715]/92 p-3 text-[#fafaf8] shadow-xl backdrop-blur ${fill ? '' : 'max-h-[46vh] overflow-y-auto scroll-thin'}`}>
      <button type="button" onClick={() => setAbierta((v) => !v)} className="flex w-full items-center justify-between text-left">
        <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-white/60">Espera tu decisión</span>
        <span className="rounded-full px-2 py-0.5 text-[12px] font-bold" style={{ background: pendientes ? LIMA : 'rgba(255,255,255,.08)', color: pendientes ? '#171715' : '#fafaf8' }}>{pendientes}</span>
      </button>
      {abierta && (
        <div className="mt-2 flex flex-col gap-2">
          {resumen && (
            <div className="rounded-xl bg-white/[0.04] px-3 py-2 text-[12.5px] leading-snug">
              <div className="mb-1 text-[11px] text-white/50">Resumen del equipo · {hora(resumen.ts)}</div>
              <div className="whitespace-pre-line">{resumen.texto}</div>
            </div>
          )}
          {!items.length && <p className="text-[12.5px] text-white/50">Nada pendiente. Cuando el equipo termine algo, aparece acá y queda hasta que decidas.</p>}
          {items.map((it) => {
            const d = dec.get(it.id);
            return (
              <div key={it.id} className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="text-[13.5px] font-bold leading-snug">{it.titulo}</div>
                  {(it.tipo || it.red) && <span className="shrink-0 rounded-full border border-white/15 px-2 py-0.5 text-[10.5px] text-white/70">{[it.tipo, it.red].filter(Boolean).join(' · ')}</span>}
                </div>
                {it.resumen && <p className="mt-1 text-[12.5px] leading-snug text-white/75">{it.resumen}</p>}
                {it.necesita && <p className="mt-1 text-[12px] leading-snug text-white/55">Necesita de vos: {it.necesita}</p>}
                {d ? (
                  <p className="mt-2 text-[12px] font-bold" style={{ color: d.decision === 'descartar' ? '#ff9b8f' : LIMA }}>
                    {ETIQUETA[d.decision]}{d.nota ? `: “${d.nota}”` : ''} · {d.aplicada ? 'el equipo ya la aplicó' : 'se aplica en la próxima corrida'}
                  </p>
                ) : editando === it.id ? (
                  <div className="mt-2 flex flex-col gap-2">
                    <textarea value={nota[it.id] ?? ''} onChange={(e) => setNota({ ...nota, [it.id]: e.target.value })} rows={3} placeholder="¿Qué cambiarías?"
                      className="w-full rounded-lg border border-white/15 bg-black/30 px-2.5 py-2 text-[13px] text-[#fafaf8] outline-none focus:border-[#A3D801]" />
                    <div className="flex gap-2">
                      <button type="button" disabled={enviando === it.id} onClick={() => decidir(it.id, 'cambios')} className="rounded-full px-3.5 py-1.5 text-[12.5px] font-bold text-[#171715] active:scale-95" style={{ background: LIMA }}>Enviar</button>
                      <button type="button" onClick={() => setEditando(null)} className="rounded-full border border-white/20 px-3.5 py-1.5 text-[12.5px] active:scale-95">Cancelar</button>
                    </div>
                  </div>
                ) : (
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button type="button" disabled={enviando === it.id} onClick={() => decidir(it.id, 'aprobar')} className="rounded-full border-2 px-3.5 py-1 text-[12.5px] font-bold transition hover:text-[#171715] active:scale-95" style={{ borderColor: LIMA }}
                      onMouseEnter={(e) => (e.currentTarget.style.background = LIMA)} onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}>Aprobar</button>
                    <button type="button" onClick={() => setEditando(it.id)} className="rounded-full border border-white/25 px-3.5 py-1 text-[12.5px] active:scale-95">Pedir cambios</button>
                    <button type="button" disabled={enviando === it.id} onClick={() => decidir(it.id, 'descartar')} className="rounded-full px-2.5 py-1 text-[12.5px] text-white/50 active:scale-95">Descartar</button>
                  </div>
                )}
              </div>
            );
          })}
          {datos?.bandeja.ts && <p className="text-[10.5px] text-white/35">Actualizado {hora(datos.bandeja.ts)}</p>}
        </div>
      )}
    </div>
  );
}
