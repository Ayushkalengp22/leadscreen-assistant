import { useState } from 'react';
import { usage } from '@bla/shared';
import type { Controller, RunState } from '../controller';
import type { ChromePage } from '../chrome';

interface Props {
  state: RunState;
  controller: Controller;
  page: ChromePage;
}

function Meter({ label, used, max }: { label: string; used: number; max: number }) {
  const pct = max > 0 ? Math.min(100, (used / max) * 100) : 0;
  return (
    <div className="rounded-lg bg-white p-2.5 shadow-sm">
      <div className="text-xs text-gray-500">{label}</div>
      <div className="text-lg font-semibold">
        {used}
        <span className="text-sm font-normal text-gray-400"> / {max}</span>
      </div>
      <div className="mt-1 h-1 rounded bg-gray-100">
        <div className={`h-1 rounded ${pct >= 100 ? 'bg-accent-600' : 'bg-brand-600'}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

async function downloadSample(page: ChromePage): Promise<boolean> {
  try {
    const html = await page.sample();
    const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `buyleads-sample-${new Date().toISOString().slice(0, 10)}.html`;
    a.click();
    URL.revokeObjectURL(url);
    return true;
  } catch {
    return false;
  }
}

export function RunTab({ state, controller, page }: Props) {
  const { limits, mode } = state;
  const u = usage(state.attempts, state.sessionStart ?? Date.now(), Date.now());
  const running = mode === 'preview' || mode === 'capture' || mode === 'awaiting_review';
  const sessionUsed = mode === 'idle' ? 0 : u.session;
  const [sampleError, setSampleError] = useState(false);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2">
        <Meter label="This run" used={sessionUsed} max={limits.sessionAllocation} />
        <Meter label="Today" used={u.today} max={limits.dailyAttemptLimit} />
        <Meter label="Last 7 days" used={u.rolling7d} max={limits.weeklyMax} />
      </div>

      <label className="block">
        <span className="text-sm font-medium">Credits for this run</span>
        <input
          type="number"
          min={0}
          max={limits.weeklyMax}
          value={limits.sessionAllocation}
          disabled={running}
          onChange={(e) => void controller.saveLimits({ ...limits, sessionAllocation: Math.max(0, Number(e.target.value) || 0) })}
          className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 disabled:bg-gray-100"
        />
      </label>

      <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
        These counts are kept by this extension only. Check your real BuyLead balance in IndiaMART, and allow for any leads bought outside
        the extension, before each run.
      </p>

      <div className="grid grid-cols-2 gap-2">
        {mode === 'paused' ? (
          <button onClick={() => void controller.resume()} className="rounded-lg bg-accent-600 py-2.5 font-semibold text-white">
            Resume capture
          </button>
        ) : (
          <button
            onClick={() => void controller.preview()}
            disabled={running}
            className="rounded-lg border-2 border-brand-600 py-2.5 font-semibold text-brand-700 disabled:opacity-40"
          >
            Preview matches
          </button>
        )}
        {running || mode === 'paused' ? (
          <button onClick={() => controller.stop()} className="rounded-lg bg-gray-800 py-2.5 font-semibold text-white">
            Stop
          </button>
        ) : (
          <button onClick={() => void controller.startCapture()} className="rounded-lg bg-accent-600 py-2.5 font-semibold text-white">
            Start capture
          </button>
        )}
      </div>

      <section>
        <h2 className="mb-2 text-sm font-semibold">Live decisions</h2>
        {state.decisions.length === 0 ? (
          <p className="text-sm text-gray-500">Press Preview matches on the BuyLeads page to see which leads fit your rules.</p>
        ) : (
          <ul className="space-y-1.5">
            {state.decisions.map((d) => (
              <li key={d.key} className="rounded-lg bg-white p-2.5 shadow-sm">
                <div className="flex items-start gap-2">
                  <span
                    className={`mt-0.5 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                      d.decision === 'match' ? 'bg-green-100 text-green-800' : d.decision === 'attempted' ? 'bg-brand-100 text-brand-700' : 'bg-gray-100 text-gray-600'
                    }`}
                  >
                    {d.decision === 'attempted' ? 'done' : d.decision}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">{d.title}</div>
                    <div className="text-xs text-gray-500">{[d.country, d.ageText].filter(Boolean).join(' · ')}</div>
                    {d.decision === 'match' && d.matched.length > 0 && <div className="text-xs text-green-700">Keyword: {d.matched.join(', ')}</div>}
                    {d.decision === 'skip' && d.reasons.map((r) => <div key={r} className="text-xs text-gray-600">• {r}</div>)}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <button onClick={() => void downloadSample(page).then((ok) => setSampleError(!ok))} className="text-xs text-gray-500 underline">
        Download page sample (for support)
      </button>
      {sampleError && <p className="text-xs text-accent-700">Open the IndiaMART BuyLeads page in the active tab first.</p>}
    </div>
  );
}
