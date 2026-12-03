// OMEN: dictado con el reconocimiento de voz del navegador (gratis; Chrome y Safari).
// Muestra lo que va entendiendo mientras hablás y explica por qué no anda cuando falla
// (antes los errores quedaban en silencio y parecía que el micrófono "no respondía").
import { useEffect, useRef, useState } from 'react';

const ERRORES: Record<string, string> = {
  'not-allowed': 'El navegador no tiene permiso para el micrófono. Tocá el candado junto a la dirección → Micrófono → Permitir, y probá de nuevo.',
  'service-not-allowed': 'El navegador no tiene permiso para el micrófono. Tocá el candado junto a la dirección → Micrófono → Permitir, y probá de nuevo.',
  'audio-capture': 'No encuentro un micrófono. Revisá que esté conectado y elegido en Windows.',
  network: 'El dictado de Chrome necesita internet y no pudo conectarse. Probá de nuevo en un momento.',
  'no-speech': 'No te escuché. Tocá el micrófono y hablá cerca.',
  'language-not-supported': 'Este navegador no dicta en español.',
};

export function useDictado(onTexto: (t: string) => void) {
  const [escuchando, setEscuchando] = useState(false);
  const [parcial, setParcial] = useState('');
  const [error, setError] = useState<string | null>(null);
  const rec = useRef<any>(null);
  const alTexto = useRef(onTexto);
  alTexto.current = onTexto;
  const W = (typeof window !== 'undefined' ? window : {}) as { SpeechRecognition?: new () => any; webkitSpeechRecognition?: new () => any };
  const SR = W.SpeechRecognition || W.webkitSpeechRecognition;
  useEffect(() => () => { try { rec.current?.abort(); } catch { /* nada */ } }, []);

  const dictar = () => {
    if (!SR) { setError('Este navegador no permite dictar. Probá con Chrome o Safari.'); return; }
    if (escuchando) { rec.current?.stop(); return; }
    setError(null); setParcial('');
    const r = new SR();
    r.lang = 'es-AR';
    r.interimResults = true;
    r.continuous = true; // sigue escuchando hasta que tocás de nuevo o te quedás callado
    r.onresult = (e: any) => {
      let fin = '', medio = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const t = e.results[i][0].transcript;
        if (e.results[i].isFinal) fin += t; else medio += t;
      }
      if (fin.trim()) alTexto.current(fin.trim());
      setParcial(medio);
    };
    r.onerror = (e: any) => { setError(ERRORES[e.error] ?? `El dictado falló (${e.error}).`); setEscuchando(false); };
    r.onend = () => { setEscuchando(false); setParcial(''); };
    rec.current = r;
    try { r.start(); setEscuchando(true); } catch { setError('No pude arrancar el dictado. Probá de nuevo.'); }
  };
  return { dictar, escuchando, parcial, error, disponible: !!SR };
}
