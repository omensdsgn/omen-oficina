// OMEN: botón de micrófono reutilizable. Suma lo dictado al texto y muestra lo que va entendiendo o el error.
import { useDictado } from '../core/voz';

export function Microfono({ onTexto, grande = false }: { onTexto: (t: string) => void; grande?: boolean }) {
  const { dictar, escuchando, parcial, error } = useDictado(onTexto);
  return (
    <div className="flex flex-col items-stretch">
      <button type="button" onClick={dictar} title={escuchando ? 'Tocá para terminar' : 'Dictar'}
        className={`shrink-0 rounded-lg border ${grande ? 'px-4 py-2 text-[15px]' : 'px-2.5 py-1.5 text-[16px]'} ${escuchando ? 'animate-pulse border-[#A3D801] text-[#A3D801]' : 'border-white/20 text-[#fafaf8]'}`}>
        {escuchando ? '● Escuchando…' : grande ? '🎤 Dictar' : '🎤'}
      </button>
      {(parcial || error) && (
        <p className={`mt-1 max-w-[260px] text-[11.5px] leading-snug ${error ? 'text-[#ff9b8f]' : 'text-white/60'}`}>{error ?? `“${parcial}”`}</p>
      )}
    </div>
  );
}
