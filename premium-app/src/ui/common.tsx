import type { ReactNode } from 'react';
import type { AgentId, AgentStatus, Speaker } from '../core/types';
import { useState } from 'react';
import { PROFILES, STATUS_COLOR, STATUS_LABEL } from '../core/agents';
import { SEAT_MODEL, roleOf } from '../core/plugin/team';
import { useOmen } from '../core/omen';

export function StatusPill({ status }: { status: AgentStatus }) {
  const c = STATUS_COLOR[status];
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold" style={{ background: `${c}22`, color: c }}>
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: c }} />
      {STATUS_LABEL[status]}
    </span>
  );
}

export function AgentBadge({ id, size = 28 }: { id: AgentId; size?: number }) {
  const p = PROFILES[id];
  const [sinFoto, setSinFoto] = useState(false);
  const pendientes = useOmen((s) => s.revision[roleOf(id)] ?? 0);
  return (
    <span className="relative inline-flex shrink-0" style={{ width: size, height: size }}>
      {sinFoto ? (
        <span className="inline-flex h-full w-full items-center justify-center rounded-full font-bold text-white" style={{ background: p.color, fontSize: size * 0.42 }}>{p.name[0]}</span>
      ) : (
        <img src={`/retratos/${SEAT_MODEL[id]}.png`} alt={p.name} onError={() => setSinFoto(true)}
          className="h-full w-full rounded-full object-cover" style={{ boxShadow: `0 0 0 2px ${p.color}` }} />
      )}
      {pendientes > 0 && (
        <span title={`${pendientes} para revisar`} className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[9.5px] font-black text-[#171715]" style={{ background: '#A3D801' }}>{pendientes}</span>
      )}
    </span>
  );
}

export function speakerName(s: Speaker) {
  if (s === 'user') return 'You';
  if (s === 'system') return 'System';
  return PROFILES[s].name;
}
export function speakerColor(s: Speaker) {
  if (s === 'user') return '#38bdf8';
  if (s === 'system') return '#8b93a7';
  return PROFILES[s].color;
}

export function Progress({ value, color = '#7c9cff', h = 6 }: { value: number; color?: string; h?: number }) {
  return (
    <div className="w-full overflow-hidden rounded-full bg-white/8" style={{ height: h }}>
      <div className="h-full rounded-full transition-[width] duration-300" style={{ width: `${Math.max(0, Math.min(100, value))}%`, background: color }} />
    </div>
  );
}

export function Section({ title, right, children, className = '', panel }: { title: string; right?: ReactNode; children: ReactNode; className?: string; panel?: string }) {
  return (
    <section className={`panel p-3 ${className}`}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">{title}</h3>
        <div className="flex items-center gap-2">
          {right}
          {panel && <Minimizar panel={panel} />}
        </div>
      </div>
      {children}
    </section>
  );
}

export function Btn({ children, onClick, variant = 'ghost', disabled, title, className = '' }: {
  children: ReactNode; onClick?: () => void; variant?: 'primary' | 'ghost' | 'danger'; disabled?: boolean; title?: string; className?: string;
}) {
  const styles = {
    primary: 'bg-accent text-slate-950 hover:brightness-110',
    ghost: 'bg-white/6 text-ink hover:bg-white/12 border border-line',
    danger: 'bg-red-500/15 text-red-300 hover:bg-red-500/25 border border-red-500/30',
  }[variant];
  return (
    <button type="button" title={title} disabled={disabled} onClick={onClick}
      className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-[13px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${styles} ${className}`}>
      {children}
    </button>
  );
}

export const clock = (ts: number) => new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

/** OMEN: botón para ocultar un panel (se vuelve a mostrar desde "Paneles" arriba) */
export function Minimizar({ panel }: { panel: string }) {
  return (
    <span role="button" tabIndex={0} title="Ocultar este panel (se vuelve a abrir desde Paneles)"
      onClick={(e) => { e.stopPropagation(); useOmen.getState().alternarPanel(panel); }}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); useOmen.getState().alternarPanel(panel); } }}
      className="inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded-md text-[15px] leading-none text-white/45 hover:bg-white/10 hover:text-white">–</span>
  );
}
