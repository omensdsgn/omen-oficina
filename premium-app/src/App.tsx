import { useEffect, useState } from 'react';
import { MOBILE } from './core/lite';
import { AnimatePresence } from 'motion/react';
import { OfficeScene } from './scene/OfficeScene';
import { RENDER } from './scene/RenderController';
import { useOffice } from './store/useOffice';
import { TopBar } from './ui/TopBar';
import { Dashboard } from './ui/Dashboard';
import { CommsPanel } from './ui/CommsPanel';
import { AgentPanel } from './ui/AgentPanel';
import { Bandeja, ItemGrande } from './ui/Bandeja';
import { useBandejaSync } from './core/bandeja';
import { ChatWindow } from './ui/ChatWindow';
import { Charla } from './ui/Charla';
import { EN_NUBE, useOmen, useVisible } from './core/omen';
import { Historial } from './ui/Historial';
import { AssignModal, ManagerModal, MeetingModal, WhiteboardModal } from './ui/Modals';
import { LifeHud, PauseMenu } from './ui/LifeHud';

export default function App() {
  const mode = useOffice((s) => s.mode);
  const selectedId = useOffice((s) => s.selectedId);
  const chatWith = useOffice((s) => s.chatWith);
  const modal = useOffice((s) => s.modal);
  const menuOpen = useOffice((s) => s.menuOpen);
  const dashboardOpen = useOffice((s) => s.dashboardOpen);
  const shot = useOffice((s) => s.shot);
  useBandejaSync();
  const verDecisiones = useVisible('decisiones');
  const verCanal = useVisible('canal');
  const historial = useOmen((o) => o.historial);
  // OMEN: en el celular los paneles se abren en su propia pantalla; tocar un agente la abre sola
  const [panelsOpen, setPanelsOpen] = useState(false);
  useEffect(() => { if (MOBILE && selectedId) setPanelsOpen(true); }, [selectedId]);

  // While a camera shot plays (for recording), hide every overlay and the 3D labels; Esc stops it.
  useEffect(() => {
    const labels = document.getElementById('label-layer');
    if (labels) labels.style.visibility = shot && RENDER?.ui !== 'full' ? 'hidden' : '';
    if (!shot) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') useOffice.getState().playShot(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [shot]);

  // Esc closes chat / modals in Overview Mode too (Virtual Life handles its own keys).
  useEffect(() => {
    if (mode !== 'overview') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const s = useOffice.getState();
      if (s.chatWith) s.openChat(null);
      else if (s.modal) s.openModal(null);
      else if (s.selectedId) s.select(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mode]);

  // Render mode (video frames for ep7): just the 3D scene, or with ui=life the walk-in HUD and chat as well.
  // ui=full: the whole interface stays on screen while shots play (for recording the live panels)
  if (RENDER && RENDER.ui !== 'full') {
    if (RENDER.ui !== 'life') return <OfficeScene />;
    return (
      <div className="relative h-full w-full">
        <div className="absolute inset-0"><OfficeScene /></div>
        {mode === 'life' && <LifeHud />}
        <div className="pointer-events-none fixed bottom-20 left-1/2 z-30 -translate-x-1/2">
          <AnimatePresence>{chatWith && (EN_NUBE ? <Charla key={chatWith} id={chatWith} /> : <ChatWindow key={chatWith} id={chatWith} />)}</AnimatePresence>
        </div>
      </div>
    );
  }

  return (
    <div className="relative h-full w-full">
      <div className="absolute inset-0">
        <OfficeScene />
      </div>

      {MOBILE && !shot && !panelsOpen && mode === 'overview' && (
        <button type="button" onClick={() => setPanelsOpen(true)}
          className="fixed bottom-5 right-5 z-40 rounded-full border-2 border-[#A3D801] bg-[#171715]/90 px-5 py-3 text-[15px] font-bold text-[#fafaf8] shadow-lg active:scale-95">
          ☰ Paneles
        </button>
      )}
      {MOBILE && panelsOpen && (
        <div className="fixed inset-0 z-40 overflow-y-auto bg-[#0b1222]/95 pb-28 backdrop-blur-sm">
          <TopBar />
          <div className="flex flex-col gap-3 px-4 pt-3 [&>*]:!w-full [&>*]:!max-w-none">
            {!selectedId && <Bandeja fill />}
            <Dashboard />
            {selectedId ? <AgentPanel key={selectedId} id={selectedId} /> : <CommsPanel />}
          </div>
          <button type="button" onClick={() => { setPanelsOpen(false); useOffice.getState().select(null); }}
            className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-full bg-[#A3D801] px-6 py-3 text-[15px] font-bold text-[#171715] shadow-lg active:scale-95">
            ✕ Volver a la oficina
          </button>
        </div>
      )}

      <div className={`pointer-events-none absolute inset-0 z-10 flex flex-col ${shot && RENDER?.ui !== 'full' ? 'invisible' : ''} ${MOBILE ? 'hidden' : ''}`}>
        <TopBar />
        <div className="flex min-h-0 flex-1 gap-3 px-4 pb-3 pt-3">
          {dashboardOpen && <Dashboard />}
          <div className="flex-1" />
          <div className="pointer-events-auto flex min-h-0 w-[360px] flex-col gap-2">
            <AnimatePresence mode="wait">
              {selectedId ? <AgentPanel key={selectedId} id={selectedId} /> : null}
            </AnimatePresence>
            {!selectedId && mode === 'overview' && verDecisiones && <Bandeja />}
            {!selectedId && mode === 'overview' && verCanal && <CommsPanel />}
          </div>
        </div>
      </div>

      {mode === 'life' && <LifeHud />}
      <AnimatePresence>{historial && <Historial key="historial" />}</AnimatePresence>
      <ItemGrande />

      <div className="pointer-events-none fixed bottom-20 left-1/2 z-30 -translate-x-1/2">
        <AnimatePresence>{chatWith && (EN_NUBE ? <Charla key={chatWith} id={chatWith} /> : <ChatWindow key={chatWith} id={chatWith} />)}</AnimatePresence>
      </div>

      <AnimatePresence>
        {modal === 'whiteboard' && <WhiteboardModal key="wb" />}
        {modal === 'meeting' && <MeetingModal key="mt" />}
        {modal === 'assign' && <AssignModal key="as" />}
        {modal === 'manager' && <ManagerModal key="mg" />}
        {menuOpen && mode === 'life' && !chatWith && !modal && <PauseMenu key="pm" />}
      </AnimatePresence>
    </div>
  );
}
