// OMEN: dictado con el reconocimiento de voz del navegador (gratis; Chrome y Safari del iPhone).
import { useRef, useState } from 'react';

export function useDictado(onTexto: (t: string) => void) {
  const [escuchando, setEscuchando] = useState(false);
  const rec = useRef<any>(null);
  const W = (typeof window !== 'undefined' ? window : {}) as { SpeechRecognition?: new () => any; webkitSpeechRecognition?: new () => any };
  const SR = W.SpeechRecognition || W.webkitSpeechRecognition;
  const dictar = () => {
    if (!SR) return false;
    if (escuchando) { rec.current?.stop(); return true; }
    const r = new SR();
    r.lang = 'es-AR';
    r.interimResults = false;
    r.onresult = (e: any) => onTexto(e.results[0][0].transcript);
    r.onend = () => setEscuchando(false);
    r.onerror = () => setEscuchando(false);
    rec.current = r;
    setEscuchando(true);
    r.start();
    return true;
  };
  return { dictar, escuchando, disponible: !!SR };
}
