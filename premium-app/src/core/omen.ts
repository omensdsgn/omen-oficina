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
};

export const useOmen = create<Omen>((set, get) => ({
  dia: leerModo(),
  alternarModo: () => {
    const dia = !get().dia;
    try { localStorage.setItem('omen-modo', dia ? 'dia' : 'noche'); } catch { /* nada */ }
    set({ dia });
  },
  revision: {},
  setRevision: (revision) => set({ revision }),
}));
