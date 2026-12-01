// Live data source for the premium office inside the Agent Office plugin.
// It reads the plugin server's event stream (GET /events, same origin) — the same Claude Code hook
// events the free office shows — or a recorded session (?replay=file.json).
// The main session is the Manager; each sub-agent's tool calls show on its own seat (see team.ts).
import type { AdapterContext, AgentDataAdapter } from '../adapter';
import type { AgentId, Lang, Project, Task } from '../types';
import { uid } from '../types';
import { PROFILES } from '../agents';
import { applyTeam, isVacant, seatFor, type TeamRole } from './team';

interface HookEvent {
  hook: string;
  tool?: string;
  input?: Record<string, unknown>;
  prompt?: string;
  agent_type?: string;
  tool_use_id?: string;
  error?: string;
  team?: TeamRole[];
  project?: string;
  text?: string;
  severity?: string;
  level?: string;
  name?: string;
  state?: string;
  agent?: string;
  ts?: number;
  async?: boolean;
}

const SPAWN = new Set(['Task', 'Agent']);
const short = (s: unknown, n: number) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t; };
const base = (p: unknown) => String(p ?? '').split('/').pop();
function describe(tool = '', input: Record<string, unknown> = {}) {
  if (input.file_path) return `${tool} ${base(input.file_path)}`;
  if (input.command) return `${tool} ${short(input.command, 60)}`;
  if (input.pattern) return `${tool} "${short(input.pattern, 30)}"`;
  if (input.url) return `${tool} ${short(input.url, 40)}`;
  return tool || 'action';
}

const CLOUD = (() => { try { return !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) || new URLSearchParams(location.search).has('cloud'); } catch { return false; } })();

export const replayUrl = () => { try { return new URLSearchParams(location.search).get('replay'); } catch { return null; } };

// In render mode (?render=…, frames stepped by hand) a recording plays on the render clock instead of
// real timers, so every video frame shows exactly the events that happened by then.
const RENDER_MODE = (() => { try { return new URLSearchParams(location.search).has('render'); } catch { return false; } })();
const queue: { at: number; fire: () => void }[] = [];
const later: { at: number; fire: () => void }[] = [];
let renderMs = 0, recordedAt = 0;
/** The adapter's clock: real time, or in render mode the recording's own time (so a slow render changes nothing). */
const now = () => (RENDER_MODE ? recordedAt + renderMs : Date.now());
/** A timer on the adapter's clock. */
function after(ms: number, fn: () => void) {
  if (!RENDER_MODE) { setTimeout(fn, ms); return; }
  later.push({ at: renderMs + ms, fire: fn });
  later.sort((a, b) => a.at - b.at);
}
/** Called by RenderController with the render time in seconds. */
export function replayAdvance(t: number) {
  renderMs = t * 1000;
  for (;;) {
    const q = queue[0], l = later[0];
    const next = q && q.at <= renderMs && (!l || l.at > renderMs || q.at <= l.at) ? queue : l && l.at <= renderMs ? later : null;
    if (!next) break;
    next.shift()!.fire();
  }
}

export class PluginAdapter implements AgentDataAdapter {
  readonly kind = 'claude-code' as const;
  readonly label = 'Claude Code (Agent Office plugin)';
  readonly isSimulated = false;
  readonly can = { submit: false, assign: false, pause: false, chat: false, speed: false };

  private ctx!: AdapterContext;
  private es: EventSource | null = null;
  private timers: ReturnType<typeof setTimeout>[] = [];
  private project: Project | null = null;
  private open = new Map<AgentId, Task & { toolUseId?: string; startedReal: number }>();
  private calm = new Map<AgentId, object>();
  onStatus?: (s: 'connecting' | 'open' | 'error') => void;
  onTeam?: () => void;

  connect(ctx: AdapterContext) {
    this.ctx = ctx;
    ctx.emit({ type: 'reset' });
    this.onStatus?.('connecting');
    const replay = replayUrl();
    if (replay) { this.replay(replay); return; }
    if (CLOUD) { this.cloud(); return; }
    fetch('/team').then((r) => r.json()).then((j) => { if (Array.isArray(j.team)) this.team(j.team); }).catch(() => {});
    this.es = new EventSource('/events');
    this.es.onopen = () => this.onStatus?.('open');
    this.es.onerror = () => this.onStatus?.('error');
    this.es.onmessage = (e) => this.receive(e.data);
  }

  private receive(raw: string) {
    try {
      const data = JSON.parse(raw);
      for (const ev of Array.isArray(data) ? data : [data]) this.handle(ev);
    } catch { /* ignore malformed */ }
  }

  // OMEN: in the cloud (oficina.omenstu.com) the events arrive over a WebSocket from the Worker,
  // fed by the bridge on the PC. Same events, same handling.
  private ws: WebSocket | null = null;
  private wsTries = 0;
  private wsPing: ReturnType<typeof setInterval> | null = null;
  private closed = false;
  private cloud() {
    this.closed = false;
    fetch('/api/team').then((r) => r.json()).then((j) => { if (Array.isArray(j.team) && j.team.length) this.team(j.team); }).catch(() => {});
    const open = () => {
      if (this.closed) return;
      const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/ws`);
      this.ws = ws;
      ws.onopen = () => { this.wsTries = 0; this.onStatus?.('open'); };
      ws.onmessage = (e) => { if (e.data !== 'pong') this.receive(String(e.data)); };
      ws.onclose = () => {
        if (this.closed) return;
        this.onStatus?.('error');
        const wait = Math.min(15000, 1000 * 2 ** this.wsTries++);
        this.timers.push(setTimeout(open, wait));
      };
    };
    open();
    this.wsPing = setInterval(() => { if (this.ws?.readyState === WebSocket.OPEN) this.ws.send('ping'); }, 30000);
  }

  private async replay(file: string) {
    try {
      const rec = await fetch(file).then((r) => r.json());
      recordedAt = Date.parse(rec.recordedAt) || Date.now();
      this.onStatus?.('open');
      // real gaps can be milliseconds; stretch them so people have time to walk
      let at = 0, prev = 0;
      for (const { t, ev } of rec.events as { t: number; ev: HookEvent }[]) {
        const gap = Math.min(Math.max(t - prev, ev.hook === 'PreToolUse' ? 900 : 300), 6000);
        prev = t; at += gap;
        if (RENDER_MODE) queue.push({ at, fire: () => this.handle(ev) });
        else this.timers.push(setTimeout(() => this.handle(ev), at));
      }
    } catch { this.onStatus?.('error'); }
  }

  disconnect() {
    this.closed = true;
    this.ws?.close();
    this.ws = null;
    if (this.wsPing) clearInterval(this.wsPing);
    this.es?.close();
    this.es = null;
    this.timers.forEach(clearTimeout);
    this.timers = [];
  }

  submitProject() {}
  assignTask() {}
  pauseAgent() {}
  resumeAgent() {}
  async ask(id: AgentId, _text: string, lang: Lang) {
    const a = this.ctx.getState().agents[id];
    const t = a.currentTaskId ? this.ctx.getState().tasks[a.currentTaskId] : null;
    if (lang === 'uz') return t ? `Men ${a.name}. Hozir "${t.title}" ustida ishlayapman. Buyruqlar terminaldagi Claude Code’dan keladi.` : `Men ${a.name}. Hozir bo‘shman: vazifani terminaldagi Claude Code beradi.`;
    return t ? `I'm ${a.name}. I'm working on "${t.title}" right now. My orders come from Claude Code in your terminal.` : `I'm ${a.name}. I'm free right now: Claude Code in your terminal hands out the work.`;
  }

  private team(team: TeamRole[]) {
    const seats = applyTeam(team);
    for (const id of seats) {
      const p = PROFILES[id];
      this.ctx.emit({ type: 'agent.patch', id, patch: { name: p.name, role: p.role, color: p.color, bio: p.bio, vacant: isVacant(id) } });
    }
    this.onTeam?.();
  }

  /** a sub-agent the team file did not list just got a seat: show it */
  private fill(seat: AgentId) {
    const a = this.ctx.getState().agents[seat];
    if (!a.vacant) return;
    const p = PROFILES[seat];
    this.patch(seat, { name: p.name, role: p.role, color: p.color, bio: p.bio, vacant: false });
    this.onTeam?.();
  }

  private log(agentId: AgentId, kind: 'action' | 'task' | 'result' | 'status' | 'error', text: string) {
    this.ctx.emit({ type: 'log', entry: { id: uid('log'), ts: now(), agentId, kind, text } });
  }
  private patch(id: AgentId, patch: Record<string, unknown>) { this.ctx.emit({ type: 'agent.patch', id, patch }); }
  private say(from: AgentId, text: string, to: AgentId | 'all' | 'user' = 'all') {
    this.ctx.emit({ type: 'message', message: { id: uid('msg'), ts: now(), from, to, text, channel: 'team' } });
  }
  private settle(id: AgentId, ms: number, patch: Record<string, unknown>) {
    const token = {};
    this.calm.set(id, token);
    after(ms, () => { if (this.calm.get(id) === token) this.patch(id, patch); });
  }

  private finish(seat: AgentId, ok = true) {
    const t = this.open.get(seat);
    if (!t) return;
    this.open.delete(seat);
    const { toolUseId: _a, startedReal: _b, ...task } = t;
    this.ctx.emit({ type: 'task.upsert', task: { ...task, status: ok ? 'completed' : 'error', progress: 100, completedAt: now() } });
    this.patch(seat, { status: ok ? 'completed' : 'error', currentTaskId: null, place: 'desk' });
    this.log(seat, ok ? 'result' : 'error', `${ok ? 'Done' : 'Failed'}: ${t.title}`);
    this.say(seat, ok ? `Done: ${t.title} ✅` : `I hit a problem on "${t.title}".`, 'manager');
    // after a finished job: a coffee, then back to the desk
    if (ok) this.settle(seat, 2500, { status: 'idle', place: 'coffee' });
    if (this.project && !this.open.size) {
      this.project.progress = 100;
      this.ctx.emit({ type: 'project.upsert', project: { ...this.project } });
    }
  }

  private handle(ev: HookEvent) {
    const { emit } = this.ctx;
    const tool = ev.tool ?? '';
    switch (ev.hook) {
      case 'Snapshot':
      case 'Team':
        if (Array.isArray(ev.team)) this.team(ev.team);
        return;
      case 'SessionStart':
        this.patch('manager', { status: 'idle', place: 'desk' });
        this.log('manager', 'status', 'Session started');
        return;
      case 'SessionEnd':
        this.patch('manager', { status: 'idle' });
        this.log('manager', 'status', 'Session closed');
        return;
      case 'UserPromptSubmit': {
        // a background sub-agent reporting back arrives as a prompt; it is not a new request
        if (/^\s*<(task-notification|agent-message)\b/.test(ev.prompt ?? '')) { this.log('manager', 'status', 'A sub-agent reported back'); return; }
        const title = short(ev.prompt, 90) || 'New request';
        this.project = { id: uid('prj'), title, status: 'running', progress: 0, createdAt: now(), taskIds: [] };
        emit({ type: 'project.upsert', project: { ...this.project } });
        emit({ type: 'message', message: { id: uid('msg'), ts: now(), from: 'user', to: 'manager', text: title, channel: 'team' } });
        this.patch('manager', { status: 'thinking', place: 'desk' });
        this.log('manager', 'task', `Request: ${title}`);
        return;
      }
      case 'PreToolUse': {
        if (SPAWN.has(tool)) {
          const seat = seatFor(String(ev.input?.subagent_type ?? ''));
          this.fill(seat);
          const title = short(ev.input?.description ?? ev.input?.prompt, 70) || 'Sub-agent task';
          const task: Task & { toolUseId?: string; startedReal: number } = {
            id: uid('task'), projectId: this.project?.id ?? null, title, assignee: seat, status: 'running', progress: 10,
            dependsOn: [], effort: 0, createdAt: now(), startedAt: now(), source: 'plan', toolUseId: ev.tool_use_id, startedReal: now(),
          };
          this.open.set(seat, task);
          if (this.project) { this.project.taskIds.push(task.id); this.project.status = 'running'; emit({ type: 'project.upsert', project: { ...this.project } }); }
          const { toolUseId: _a, startedReal: _b, ...plain } = task;
          emit({ type: 'task.upsert', task: plain });
          this.calm.delete(seat);
          this.patch(seat, { status: 'working', currentTaskId: task.id, place: 'desk' });
          this.patch('manager', { status: 'working' });
          this.say('manager', `${PROFILES[seat].name}, ${title}`, seat);
          this.log('manager', 'task', `→ ${PROFILES[seat].name}: ${title}`);
          return;
        }
        const who = seatFor(ev.agent_type);
        this.fill(who);
        const t = this.open.get(who);
        if (t) {
          t.progress = Math.min(92, t.progress + 9);
          const { toolUseId: _a, startedReal: _b, ...plain } = t;
          emit({ type: 'task.upsert', task: plain });
        }
        this.calm.delete(who);
        this.patch(who, { status: 'working', place: 'desk' });
        this.log(who, 'action', describe(tool, ev.input));
        return;
      }
      case 'PostToolUse': {
        if (SPAWN.has(tool)) {
          // a foreground sub-agent returns here; a background one returns at once (async) and ends with SubagentStop
          if (ev.async) return;
          const seat = seatFor(String(ev.input?.subagent_type ?? ''));
          const t = this.open.get(seat);
          if (t && now() - t.startedReal > 2500) this.finish(seat, true);
        }
        return;
      }
      case 'PostToolUseFailure': {
        const who = seatFor(ev.agent_type);
        const err = short(String(ev.error ?? '').split('\n').find((l) => l.trim()) ?? '', 90);
        this.patch(who, { status: 'error' });
        this.log(who, 'error', `${tool} failed${err ? `: ${err}` : ''}`);
        this.settle(who, 4000, { status: 'working' });
        return;
      }
      case 'SubagentStop': {
        const seat = seatFor(ev.agent_type);
        if (this.open.has(seat)) this.finish(seat, true);
        // its task was already closed: just make sure nobody is left "working"
        else if (seat !== 'manager') this.settle(seat, 800, { status: 'idle' });
        return;
      }
      case 'Stop':
        if (!this.open.size) {
          if (this.project) {
            this.project.status = 'completed'; this.project.progress = 100; this.project.completedAt = now();
            emit({ type: 'project.upsert', project: { ...this.project } });
          }
          this.patch('manager', { status: 'completed' });
          this.log('manager', 'result', 'Answer ready');
          this.settle('manager', 3000, { status: 'idle' });
        }
        return;
      case 'Log':
      case 'Service': {
        const who = seatFor(ev.agent);
        const bad = /major|critical|moderate|error/.test(`${ev.severity ?? ''} ${ev.level ?? ''}`) || (ev.state && ev.state !== 'up');
        const text = ev.hook === 'Service' ? `${ev.name}: ${ev.state}` : short(ev.text, 110);
        this.log(who, bad ? 'error' : 'status', text);
        return;
      }
    }
  }
}
