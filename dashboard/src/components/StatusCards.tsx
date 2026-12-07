import type { Summary } from '../lib/api';
import { formatDateTime, timeAgo } from '../lib/format';

const MODE_LABEL: Record<string, string> = {
  idle: 'Online · idle',
  preview: 'Previewing',
  capture: 'Capturing',
  awaiting_review: 'Waiting for review',
  paused: 'Paused',
  offline: 'Offline',
  not_connected: 'Not connected',
};

function Bar({ value, max }: { value: number; max: number }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div className="h-1.5 rounded-full bg-canvas">
      <div className={`h-1.5 rounded-full ${pct >= 100 ? 'bg-accent-600' : 'bg-brand-500'}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

export function StatusCards({ s }: { s: Summary }) {
  const botColor = s.bot.online ? (s.bot.mode === 'paused' ? 'bg-amber-500' : 'bg-green-500') : 'bg-accent-600';
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <div className="card flex flex-col">
        <div className="text-sm text-muted">Bot</div>
        <div className="mt-3 flex items-center gap-2.5">
          <span className={`h-2.5 w-2.5 rounded-full ${botColor}`} />
          <span className="text-3xl font-semibold tracking-tight">{s.bot.online ? 'Online' : 'Offline'}</span>
        </div>
        <div className="mt-1 text-sm text-muted">{MODE_LABEL[s.bot.mode] ?? s.bot.mode}</div>
        <div className="mt-auto pt-4 text-sm text-muted">
          {s.bot.lastSeenAt ? `Last seen ${timeAgo(s.bot.lastSeenAt)}` : 'Connect the extension from its Account tab'}
        </div>
      </div>

      <div className="card flex flex-col">
        <div className="text-sm text-muted">Today&apos;s leads</div>
        <div className="mt-3 text-3xl font-semibold tracking-tight">
          {s.today.captured}
          <span className="text-xl font-normal text-muted"> / {s.today.dailyLimit}</span>
        </div>
        <div className="mt-1 text-sm text-muted">
          {s.today.attempts} attempt{s.today.attempts === 1 ? '' : 's'} · {s.seenToday.matched} of {s.seenToday.seen} seen matched
        </div>
        <div className="mt-auto pt-4">
          <Bar value={s.today.attempts} max={s.today.dailyLimit} />
          <div className="mt-2 text-sm text-muted">Daily attempt limit {s.today.dailyLimit}</div>
        </div>
      </div>

      <div className="card flex flex-col">
        <div className="text-sm text-muted">Credits · last 7 days</div>
        <div className="mt-3 text-3xl font-semibold tracking-tight">
          {s.week.used}
          <span className="text-xl font-normal text-muted"> / {s.week.max}</span>
        </div>
        <div className="mt-1 text-sm text-muted">Counted by the extension, not IndiaMART</div>
        <div className="mt-auto pt-4">
          <Bar value={s.week.used} max={s.week.max} />
          <div className="mt-2 text-sm text-muted">{Math.max(0, s.week.max - s.week.used)} left this week</div>
        </div>
      </div>

      <div className="card flex flex-col">
        <div className="text-sm text-muted">Plan</div>
        <div className={`mt-3 text-3xl font-semibold tracking-tight ${s.user.planActive ? 'text-green-700' : 'text-accent-600'}`}>
          {s.user.planActive ? 'Active' : 'Expired'}
        </div>
        <div className="mt-auto pt-4 text-sm text-muted">
          {s.user.planExpiresAt ? `${s.user.planActive ? 'Ends' : 'Ended'} ${formatDateTime(s.user.planExpiresAt)}` : 'No expiry date'}
        </div>
      </div>
    </div>
  );
}

/** Things the client should act on, most urgent first. */
export function Alerts({ s }: { s: Summary }) {
  const items: { tone: 'red' | 'amber'; title: string; body: string }[] = [];
  if (!s.user.planActive) items.push({ tone: 'red', title: 'Plan expired', body: 'The extension cannot capture leads until the plan is renewed. Preview still works.' });
  if (s.pendingReview > 0)
    items.push({
      tone: 'amber',
      title: `${s.pendingReview} capture${s.pendingReview === 1 ? '' : 's'} waiting for review`,
      body: 'Check IndiaMART Lead Manager, then answer in the extension. Capture stays paused until then.',
    });
  if (s.bot.online && s.bot.mode === 'paused' && s.bot.message) items.push({ tone: 'amber', title: 'Extension paused', body: s.bot.message });
  if (!items.length) return null;
  return (
    <div className="space-y-3">
      {items.map((i) => (
        <div key={i.title} className={`rounded-2xl px-6 py-4 ${i.tone === 'red' ? 'bg-red-50 text-red-900' : 'bg-amber-50 text-amber-900'}`}>
          <div className="font-semibold">{i.title}</div>
          <div className="text-sm">{i.body}</div>
        </div>
      ))}
    </div>
  );
}
