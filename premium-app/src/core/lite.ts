// OMEN: modo liviano para celulares y tablets (en el iPhone, Safari cerraba la pestaña por memoria).
// Sin sombras dinámicas ni posprocesado, resolución 1×, sin personajes de fondo.
// Forzar: ?lite (liviano) o ?full (completo) en la dirección.
export const LITE = (() => {
  try {
    const q = new URLSearchParams(location.search);
    if (q.has('full')) return false;
    if (q.has('lite')) return true;
    return matchMedia('(pointer: coarse)').matches || Math.min(screen.width, screen.height) < 820;
  } catch {
    return false;
  }
})();

// OMEN: pantalla chica (celular): los paneles van en su propia pantalla, con un botón para abrir y cerrar.
export const MOBILE = (() => {
  try { return matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 820; } catch { return false; }
})();
