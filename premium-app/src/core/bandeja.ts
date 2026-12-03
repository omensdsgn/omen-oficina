// OMEN: lo que espera la decisión de Matías, compartido entre la bandeja y la ficha de cada agente.
import { useEffect } from 'react';
import { create } from 'zustand';
import { EN_NUBE, useOmen } from './omen';

export type ItemBandeja = { id: string; titulo: string; tipo?: string; red?: string; resumen?: string; necesita?: string; archivo?: string; agente?: string };
export type Decision = { id: string; decision: 'aprobar' | 'cambios' | 'descartar' | 'pedido'; nota?: string | null; ts: number; aplicada: number };
/** Algo que llegó de afuera y conviene mirar (por ahora: un cliente envió su brief en brief.omenstu.com). */
export type Aviso = { id: string; tipo: 'brief'; ts: number; visto: boolean; ref: string; cliente: string; contacto: string; servicios: string[]; resumen: string; link: string | null };
export type DatosBandeja = { bandeja: { items: ItemBandeja[]; ts: number | null }; resumenes: { texto: string; ts: number }[]; decisiones: Decision[]; avisos?: Aviso[] };

/** A quién le toca cada pendiente: si el equipo lo dice, ese; si no, las piezas son de Diseño y lo demás de Ideas y copy. */
export const duenio = (it: ItemBandeja) => it.agente ?? (/pieza/i.test(it.tipo ?? '') ? 'diseno' : 'ideas-copy');

type Store = {
  datos: DatosBandeja | null;
  enviando: string | null;
  cargar: () => Promise<void>;
  decidir: (id: string, decision: Decision['decision'], nota?: string) => Promise<boolean>;
  listo: (id: string) => Promise<boolean>;
};

export const useBandeja = create<Store>((set, get) => ({
  datos: null,
  enviando: null,
  cargar: async () => {
    try {
      const r = await fetch('/api/bandeja', { cache: 'no-store' });
      if (!r.ok) return;
      const d: DatosBandeja = await r.json();
      set({ datos: d });
      const decididas = new Set(d.decisiones.map((x) => x.id));
      const rev: Record<string, number> = {};
      for (const it of d.bandeja.items) if (!decididas.has(it.id)) { const k = duenio(it); rev[k] = (rev[k] ?? 0) + 1; }
      useOmen.getState().setRevision(rev);
    } catch { /* sin conexión: se reintenta */ }
  },
  listo: async (id) => {
    set({ enviando: id });
    try {
      const r = await fetch('/api/bandeja/aviso', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id }) });
      await get().cargar();
      return r.ok;
    } finally { set({ enviando: null }); }
  },
  decidir: async (id, decision, nota) => {
    set({ enviando: id });
    try {
      const r = await fetch('/api/bandeja/decision', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id, decision, nota: decision === 'cambios' ? nota || '' : null }) });
      await get().cargar();
      return r.ok;
    } finally { set({ enviando: null }); }
  },
}));

/** Se monta una vez (en App): trae la bandeja al abrir, cada 30 s y al volver a la pestaña. */
export function useBandejaSync() {
  useEffect(() => {
    if (!EN_NUBE) return;
    const { cargar } = useBandeja.getState();
    cargar();
    const t = setInterval(cargar, 30000);
    const foco = () => cargar();
    window.addEventListener('focus', foco);
    return () => { clearInterval(t); window.removeEventListener('focus', foco); };
  }, []);
}
