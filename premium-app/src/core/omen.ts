// OMEN: estado propio de la oficina en la nube (modo día/noche y "para revisar" por agente).
import { create } from 'zustand';

export const EN_NUBE = (() => {
  try { return !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) || new URLSearchParams(location.search).has('cloud'); } catch { return false; }
})();

const leerModo = (): boolean => {
  try {
    const g = localStorage.getItem('omen-modo');
    if (g) return g === 'dia';
  } catch { /* sin almacenamiento */ }
  const h = new Date().getHours();
  return h >= 7 && h < 19; // de día según la hora, hasta que Matías elija
};

type Omen = {
  dia: boolean;
  alternarModo: () => void;
  /** rol del agente (ideas-copy, diseno…) → cosas esperando la revisión de Matías */
  revision: Record<string, number>;
  setRevision: (r: Record<string, number>) => void;
  /** paneles que Matías ocultó (se recuerda en este navegador) */
  ocultos: string[];
  alternarPanel: (id: string) => void;
  mostrarTodos: (ver: boolean) => void;
  historial: boolean;
  verHistorial: (v: boolean) => void;
  /** pendiente abierto en grande */
  itemAbierto: string | null;
  abrirItem: (id: string | null) => void;
};

export const PANELES: { id: string; nombre: string }[] = [
  { id: 'resumen', nombre: 'Números del día' },
  { id: 'equipo', nombre: 'Equipo' },
  { id: 'tareas', nombre: 'Tareas' },
  { id: 'actividad', nombre: 'Actividad reciente' },
  { id: 'decisiones', nombre: 'Espera tu decisión' },
  { id: 'canal', nombre: 'Canal del equipo' },
];
const leerOcultos = (): string[] => {
  try { return JSON.parse(localStorage.getItem('omen-paneles') || '[]'); } catch { return []; }
};
const guardarOcultos = (o: string[]) => { try { localStorage.setItem('omen-paneles', JSON.stringify(o)); } catch { /* nada */ } };

export const useOmen = create<Omen>((set, get) => ({
  dia: leerModo(),
  alternarModo: () => {
    const dia = !get().dia;
    try { localStorage.setItem('omen-modo', dia ? 'dia' : 'noche'); } catch { /* nada */ }
    set({ dia });
  },
  revision: {},
  setRevision: (revision) => set({ revision }),
  ocultos: leerOcultos(),
  alternarPanel: (id) => {
    const o = get().ocultos.includes(id) ? get().ocultos.filter((x) => x !== id) : [...get().ocultos, id];
    guardarOcultos(o);
    set({ ocultos: o });
  },
  mostrarTodos: (ver) => {
    const o = ver ? [] : PANELES.map((p) => p.id);
    guardarOcultos(o);
    set({ ocultos: o });
  },
  historial: false,
  verHistorial: (historial) => set({ historial }),
  itemAbierto: null,
  abrirItem: (itemAbierto) => set({ itemAbierto }),
}));

/** ¿está visible este panel? */
export const useVisible = (id: string) => useOmen((o) => !o.ocultos.includes(id));
