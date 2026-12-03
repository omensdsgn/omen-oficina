// OMEN: "Espera tu decisión". Lo que dejó el equipo (ideas, piezas, consultas) queda acá hasta que Matías decide,
// aunque no esté conectado cuando corren los agentes. La decisión se guarda en la oficina y el equipo la aplica
// en su próxima corrida. Solo existe en la nube (oficina.omenstu.com).
import { useEffect, useState } from 'react';
import { EN_NUBE, useOmen } from '../core/omen';
import { useBandeja, type Aviso, type Decision, type ItemBandeja } from '../core/bandeja';
import { Minimizar } from './common';
import { Microfono } from './Microfono';
const LIMA = '#A3D801';
const hora = (ts: number) => new Date(ts).toLocaleString('es-AR', { weekday: 'short', hour: '2-digit', minute: '2-digit' });
const ETIQUETA: Record<Decision['decision'], string> = { aprobar: 'Aprobada', cambios: 'Cambios pedidos', descartar: 'Descartada', pedido: 'Pedido' };

export function Bandeja({ fill = false }: { fill?: boolean }) {
  const datos = useBandeja((b) => b.datos);
  const cargar = useBandeja((b) => b.cargar);
  const [abierta, setAbierta] = useState(true);
  const [enviando, setEnviando] = useState<string | null>(null);
  const [pedido, setPedido] = useState('');
  const [aviso, setAviso] = useState<string | null>(null);

  const pedir = async (texto: string) => {
    const t = texto.trim();
    if (!t) return;
    setEnviando('pedido');
    try {
      const r = await fetch('/api/bandeja/pedido', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ texto: t }) });
      const j = r.ok ? await r.json() : null;
      setAviso(!j ? 'No se pudo enviar. Probá de nuevo.' : j.lanzado ? 'Listo: el equipo ya arrancó con tu pedido. Lo ves trabajar en la oficina.' : 'Anotado: el equipo lo hace en la próxima corrida (días hábiles 8:47).');
      if (j) setPedido('');
      cargar();
    } finally { setEnviando(null); }
  };

  if (!EN_NUBE) return null;

  const items = datos?.bandeja.items ?? [];
  const dec = new Map((datos?.decisiones ?? []).filter((d) => d.decision !== 'pedido').map((d) => [d.id, d]));
  const pedidos = (datos?.decisiones ?? []).filter((d) => d.decision === 'pedido' && !d.aplicada);
  const avisos = datos?.avisos ?? [];
  const pendientes = items.filter((i) => !dec.has(i.id)).length + avisos.length;
  const resumen = datos?.resumenes?.[0];

  return (
    <div className={`pointer-events-auto rounded-2xl border border-white/10 bg-[#171715]/92 p-3 text-[#fafaf8] shadow-xl backdrop-blur ${fill ? '' : 'max-h-[46vh] overflow-y-auto scroll-thin'}`}>
      <button type="button" onClick={() => setAbierta((v) => !v)} className="flex w-full items-center justify-between text-left">
        <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-white/60">Espera tu decisión</span>
        <span className="ml-auto mr-2">{!fill && <Minimizar panel="decisiones" />}</span>
        <span className="rounded-full px-2 py-0.5 text-[12px] font-bold" style={{ background: pendientes ? LIMA : 'rgba(255,255,255,.08)', color: pendientes ? '#171715' : '#fafaf8' }}>{pendientes}</span>
      </button>
      {abierta && (
        <div className="mt-2 flex flex-col gap-2">
          <div className="rounded-xl border border-white/10 bg-black/20 p-2.5">
            <div className="mb-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-white/50">Pedile algo al equipo</div>
            <div className="flex gap-2">
              <textarea value={pedido} onChange={(e) => setPedido(e.target.value)} rows={2} placeholder="Ej.: armá 3 ideas para LinkedIn sobre el caso Liderarte"
                className="min-w-0 flex-1 resize-none rounded-lg border border-white/15 bg-black/30 px-2.5 py-1.5 text-[13px] text-[#fafaf8] outline-none focus:border-[#A3D801]" />
              <Microfono onTexto={(t) => setPedido((p) => `${p ? p + ' ' : ''}${t}`)} />
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" disabled={!pedido.trim() || enviando === 'pedido'} onClick={() => pedir(pedido)} className="rounded-full px-3.5 py-1 text-[12.5px] font-bold text-[#171715] disabled:opacity-40 active:scale-95" style={{ background: LIMA }}>Enviar pedido</button>
              <button type="button" disabled={enviando === 'pedido'} onClick={() => pedir('Sumá 3 ideas nuevas a la cola, variando red y pilar.')} className="rounded-full border border-white/25 px-3.5 py-1 text-[12.5px] active:scale-95">＋ 3 ideas más</button>
            </div>
            {aviso && <p className="mt-1.5 text-[12px] text-white/70">{aviso}</p>}
            {pedidos.length > 0 && <p className="mt-1 text-[11.5px] text-white/45">En espera: {pedidos.map((p) => `“${(p.nota || '').slice(0, 40)}”`).join(', ')}</p>}
          </div>
          {resumen && (
            <div className="rounded-xl bg-white/[0.04] px-3 py-2 text-[12.5px] leading-snug">
              <div className="mb-1 text-[11px] text-white/50">Resumen del equipo · {hora(resumen.ts)}</div>
              <div className="whitespace-pre-line">{resumen.texto}</div>
            </div>
          )}
          {avisos.map((a) => <AvisoBrief key={a.id} a={a} />)}
          {!items.length && !avisos.length && <p className="text-[12.5px] text-white/50">Nada pendiente. Cuando el equipo termine algo, aparece acá y queda hasta que decidas.</p>}
          {items.map((it) => <ItemPendiente key={it.id} it={it} d={dec.get(it.id)} />)}
          {datos?.bandeja.ts && <p className="text-[10.5px] text-white/35">Actualizado {hora(datos.bandeja.ts)}</p>}
        </div>
      )}
    </div>
  );
}

/** Un cliente envió su brief: se ve hasta tocar "Listo". "Ver respuestas" abre el panel de briefs en ese brief. */
function AvisoBrief({ a }: { a: Aviso }) {
  const enviando = useBandeja((b) => b.enviando);
  const listo = useBandeja((b) => b.listo);
  const [ver, setVer] = useState(false);
  return (
    <div className="rounded-xl border px-3 py-2.5 text-[#fafaf8]" style={{ borderColor: 'rgba(163,216,1,.45)', background: 'rgba(163,216,1,.06)' }}>
      <div className="flex items-start justify-between gap-2">
        <div className="text-[13.5px] font-bold leading-snug">Brief recibido · {a.cliente}</div>
        <span className="shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-bold text-[#171715]" style={{ background: LIMA }}>{a.ref}</span>
      </div>
      {a.servicios.length > 0 && <p className="mt-1 text-[12.5px] leading-snug text-white/75">{a.servicios.join(' · ')}</p>}
      {a.contacto && <p className="mt-0.5 text-[12px] leading-snug text-white/55">{a.contacto} · {hora(a.ts)}</p>}
      {ver && a.resumen && <div className="mt-2 max-h-[36vh] overflow-y-auto whitespace-pre-line rounded-lg bg-black/25 px-2.5 py-2 text-[12px] leading-snug text-white/80 scroll-thin">{a.resumen}</div>}
      <div className="mt-2 flex flex-wrap gap-2">
        {a.link && <a href={a.link} target="_blank" rel="noopener" className="rounded-full px-3.5 py-1 text-[12.5px] font-bold text-[#171715] active:scale-95" style={{ background: LIMA }}>Ver respuestas</a>}
        {a.resumen && <button type="button" onClick={() => setVer((v) => !v)} className="rounded-full border border-white/25 px-3.5 py-1 text-[12.5px] active:scale-95">{ver ? 'Ocultar resumen' : 'Resumen'}</button>}
        <button type="button" disabled={enviando === a.id} onClick={() => listo(a.id)} className="rounded-full px-2.5 py-1 text-[12.5px] text-white/50 active:scale-95">Listo</button>
      </div>
    </div>
  );
}

/** Una tarjeta de "Espera tu decisión" con sus botones. Se usa en la bandeja y en la ficha de cada agente. */
export function ItemPendiente({ it, d, grande = false }: { it: ItemBandeja; d?: Decision; grande?: boolean }) {
  const enviando = useBandeja((b) => b.enviando);
  const decidir = useBandeja((b) => b.decidir);
  const [editando, setEditando] = useState(false);
  const [nota, setNota] = useState('');
  return (
    <div className={grande ? 'text-[#fafaf8]' : 'rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-[#fafaf8]'}>
      <div className="flex items-start justify-between gap-2">
        {grande
          ? <h2 className="text-[22px] font-bold leading-tight">{it.titulo}</h2>
          : <button type="button" onClick={() => useOmen.getState().abrirItem(it.id)} title="Ver en grande" className="text-left text-[13.5px] font-bold leading-snug hover:text-[#A3D801]">{it.titulo} <span className="text-[11px] font-normal text-white/45">⤢</span></button>}
        {(it.tipo || it.red) && <span className={`shrink-0 rounded-full border border-white/15 px-2 py-0.5 text-white/70 ${grande ? 'text-[12px]' : 'text-[10.5px]'}`}>{[it.tipo, it.red].filter(Boolean).join(' · ')}</span>}
      </div>
      {it.resumen && <p className={grande ? 'mt-3 whitespace-pre-line text-[15px] leading-relaxed text-white/85' : 'mt-1 line-clamp-3 text-[12.5px] leading-snug text-white/75'}>{it.resumen}</p>}
      {it.necesita && (grande
        ? <div className="mt-4 rounded-xl border border-[#A3D801]/40 bg-[#A3D801]/[0.06] p-3"><div className="mb-1 text-[11px] font-bold uppercase tracking-[0.12em] text-[#A3D801]">Necesita de vos</div><p className="whitespace-pre-line text-[14px] leading-relaxed text-white/85">{it.necesita}</p></div>
        : <p className="mt-1 line-clamp-2 text-[12px] leading-snug text-white/55">Necesita de vos: {it.necesita}</p>)}
      {grande && it.archivo && <p className="mt-3 text-[12px] text-white/45">Archivo: {it.archivo}</p>}
      {d ? (
        <p className="mt-2 text-[12px] font-bold" style={{ color: d.decision === 'descartar' ? '#ff9b8f' : LIMA }}>
          {ETIQUETA[d.decision]}{d.nota ? `: “${d.nota}”` : ''} · {d.aplicada ? 'el equipo ya la aplicó' : 'se aplica en la próxima corrida'}
        </p>
      ) : editando ? (
        <div className="mt-2 flex flex-col gap-2">
          <div className="flex items-start gap-2">
            <textarea value={nota} onChange={(e) => setNota(e.target.value)} rows={grande ? 6 : 3} placeholder="¿Qué cambiarías? Podés escribirlo o dictarlo."
              className={`w-full rounded-lg border border-white/15 bg-black/30 px-2.5 py-2 text-[#fafaf8] outline-none focus:border-[#A3D801] ${grande ? 'text-[15px]' : 'text-[13px]'}`} />
            <Microfono grande={grande} onTexto={(t) => setNota((n) => `${n ? n + ' ' : ''}${t}`)} />
          </div>
          <div className="flex gap-2">
            <button type="button" disabled={enviando === it.id || !nota.trim()} onClick={async () => { if (await decidir(it.id, 'cambios', nota)) setEditando(false); }} className="rounded-full px-3.5 py-1.5 text-[12.5px] font-bold text-[#171715] disabled:opacity-40 active:scale-95" style={{ background: LIMA }}>Enviar</button>
            <button type="button" onClick={() => setEditando(false)} className="rounded-full border border-white/20 px-3.5 py-1.5 text-[12.5px] active:scale-95">Cancelar</button>
          </div>
        </div>
      ) : (
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" disabled={enviando === it.id} onClick={() => decidir(it.id, 'aprobar')} className="rounded-full border-2 px-3.5 py-1 text-[12.5px] font-bold transition hover:text-[#171715] active:scale-95" style={{ borderColor: LIMA }}
            onMouseEnter={(e) => (e.currentTarget.style.background = LIMA)} onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}>Aprobar</button>
          <button type="button" onClick={() => setEditando(true)} className="rounded-full border border-white/25 px-3.5 py-1 text-[12.5px] active:scale-95">Pedir cambios</button>
          <button type="button" disabled={enviando === it.id} onClick={() => decidir(it.id, 'descartar')} className="rounded-full px-2.5 py-1 text-[12.5px] text-white/50 active:scale-95">Descartar</button>
        </div>
      )}
    </div>
  );
}

/** La tarjeta en grande, en el centro de la pantalla, para leerla bien y pedir cambios cómodo. */
export function ItemGrande() {
  const id = useOmen((o) => o.itemAbierto);
  const datos = useBandeja((b) => b.datos);
  useEffect(() => {
    if (!id) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') useOmen.getState().abrirItem(null); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [id]);
  if (!id) return null;
  const it = datos?.bandeja.items.find((x) => x.id === id);
  const d = datos?.decisiones.find((x) => x.id === id && x.decision !== 'pedido');
  const cerrar = () => useOmen.getState().abrirItem(null);
  return (
    <div onClick={cerrar} onKeyDown={(e) => e.key === 'Escape' && cerrar()} className="pointer-events-auto fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-3 backdrop-blur-sm">
      <div onClick={(e) => e.stopPropagation()} className="scroll-thin max-h-[88vh] w-[min(720px,96vw)] overflow-y-auto rounded-2xl border border-white/10 bg-[#171715] p-6 shadow-2xl">
        <div className="mb-3 flex justify-end"><button type="button" onClick={cerrar} className="rounded-full px-2.5 py-1 text-[18px] text-white/60 hover:text-white" title="Cerrar">✕</button></div>
        {it ? <ItemPendiente it={it} d={d} grande /> : <p className="text-white/60">Este pendiente ya no está en la bandeja.</p>}
      </div>
    </div>
  );
}
