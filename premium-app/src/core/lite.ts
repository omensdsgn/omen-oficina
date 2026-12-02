// OMEN: modo liviano para celulares y tablets (en el iPhone, Safari cerraba la pestaña por memoria).
// Sin sombras dinámicas ni posprocesado, resolución 1×, sin personajes de fondo.
// Forzar: ?lite (liviano) o ?full (completo) en la dirección.
// Calidad elegida con el botón (se recuerda en ese navegador) o detectada sola si la compu va lenta.
export type Calidad = 'alta' | 'liviana';
const leer = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
export const CALIDAD_ELEGIDA = leer('omen-calidad') as Calidad | null;
export const CALIDAD_DETECTADA = leer('omen-calidad-auto') as Calidad | null;

export const LITE = (() => {
  try {
    const q = new URLSearchParams(location.search);
    if (q.has('full')) return false;
    if (q.has('lite')) return true;
    if (CALIDAD_ELEGIDA) return CALIDAD_ELEGIDA === 'liviana';
    if (CALIDAD_DETECTADA === 'liviana') return true;
    return matchMedia('(pointer: coarse)').matches || Math.min(screen.width, screen.height) < 820;
  } catch {
    return false;
  }
})();

/** El botón: guarda la calidad y recarga (la escena se arma de nuevo; los modelos ya están en caché). */
export function elegirCalidad(c: Calidad) {
  try { localStorage.setItem('omen-calidad', c); localStorage.removeItem('omen-calidad-auto'); } catch { /* nada */ }
  location.reload();
}

/** Si nadie eligió calidad y la oficina va lenta, pasa sola a liviana (una vez; queda recordado en ese navegador). */
export function pasarALivianaSola() {
  try { localStorage.setItem('omen-calidad-auto', 'liviana'); } catch { return; }
  const aviso = document.createElement('div');
  aviso.textContent = 'Esta compu va lenta con la calidad alta: paso a calidad liviana…';
  Object.assign(aviso.style, { position: 'fixed', left: '50%', top: '72px', transform: 'translateX(-50%)', zIndex: '9999', background: '#171715', color: '#fafaf8',
    border: '1px solid #A3D801', borderRadius: '12px', padding: '10px 16px', font: '600 13px system-ui, sans-serif' });
  document.body.appendChild(aviso);
  setTimeout(() => location.reload(), 1800);
}

// OMEN: pantalla chica (celular): los paneles van en su propia pantalla, con un botón para abrir y cerrar.
export const MOBILE = (() => {
  try { return matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 820; } catch { return false; }
})();
