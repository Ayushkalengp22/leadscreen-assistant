import type { Attempt } from '@bla/shared';

const STATUS = {
  pending_review: { label: 'Waiting for review', cls: 'bg-amber-100 text-amber-800' },
  confirmed: { label: 'Captured', cls: 'bg-green-100 text-green-800' },
  not_captured: { label: 'Not captured', cls: 'bg-gray-100 text-gray-600' },
} as const;

/** Capture attempts from the last 30 days, newest first, grouped by day. */
export function HistoryTab({ attempts }: { attempts: Attempt[] }) {
  if (attempts.length === 0) return <p className="text-sm text-gray-500">No capture attempts yet.</p>;
  const byDay = new Map<string, Attempt[]>();
  for (const a of [...attempts].sort((x, y) => y.at - x.at)) {
    const day = new Date(a.at).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
    byDay.set(day, [...(byDay.get(day) ?? []), a]);
  }
  return (
    <div className="space-y-4">
      {[...byDay].map(([day, list]) => (
        <section key={day}>
          <h3 className="mb-1.5 flex justify-between text-sm font-semibold">
            {day}
            <span className="font-normal text-gray-500">{list.filter((a) => a.status === 'confirmed').length} captured</span>
          </h3>
          <ul className="space-y-1">
            {list.map((a) => (
              <li key={a.id} className="flex items-center gap-2 rounded-lg bg-white px-2.5 py-2 shadow-sm">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm">{a.title}</div>
                  <div className="text-xs text-gray-500">{new Date(a.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>
                </div>
                <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${STATUS[a.status].cls}`}>{STATUS[a.status].label}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
