import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { Controller } from './controller';
import { ChromePage, chromeStore } from './chrome';
import { RunTab } from './components/RunTab';
import { RulesTab } from './components/RulesTab';
import { HistoryTab } from './components/HistoryTab';
import { ReviewQueue } from './components/ReviewQueue';
import { AccountTab } from './components/AccountTab';
import { Sync } from './sync';

const page = new ChromePage();
const controller = new Controller(page, chromeStore);
const sync = new Sync(controller, chromeStore);

const MODE_LABEL = {
  idle: 'Idle',
  preview: 'Preview mode',
  capture: 'Capturing',
  awaiting_review: 'Waiting for review',
  paused: 'Paused',
} as const;

type Tab = 'run' | 'rules' | 'history' | 'account';

export function App() {
  const state = useSyncExternalStore(controller.subscribe, controller.getState);
  const syncState = useSyncExternalStore(sync.subscribe, sync.getState);
  const [tab, setTab] = useState<Tab>('run');

  useEffect(() => {
    void controller.load().then(() => sync.init());
    const off = page.onPageChanged(() => void controller.onPageChanged());
    // Safety net in case a page change is missed: re-check every 20 s while running.
    const timer = setInterval(() => void controller.onPageChanged(), 20_000);
    return () => {
      off();
      clearInterval(timer);
      sync.dispose();
    };
  }, []);

  const pending = useMemo(() => state.attempts.filter((a) => a.status === 'pending_review'), [state.attempts]);

  if (!state.loaded) return <div className="p-4 text-gray-500">Loading…</div>;

  return (
    <div className="flex min-h-screen flex-col">
      <header className="flex items-center gap-2 border-b border-brand-100 bg-white px-4 py-3">
        <div className="grid h-8 w-8 place-items-center rounded-lg bg-brand-700 text-xs font-bold text-white">BA</div>
        <h1 className="flex-1 text-base font-semibold">BuyLead Assistant</h1>
        <span
          title={syncState.account ? (syncState.error ? 'Sync problem' : 'Connected') : 'Not connected'}
          className={`h-2 w-2 rounded-full ${!syncState.account ? 'bg-gray-300' : syncState.error ? 'bg-amber-500' : 'bg-green-500'}`}
        />
        <span className="rounded-full bg-brand-100 px-2.5 py-1 text-xs font-semibold text-brand-700">{MODE_LABEL[state.mode]}</span>
      </header>

      {state.message && (
        <div className={`mx-4 mt-3 rounded-lg px-3 py-2 text-sm ${state.mode === 'paused' ? 'bg-amber-50 text-amber-900' : 'bg-brand-50 text-brand-700'}`}>
          {state.message}
        </div>
      )}

      <ReviewQueue pending={pending} onReview={(id, s) => void controller.review(id, s)} />

      <nav className="mx-4 mt-3 flex gap-1 rounded-lg bg-brand-50 p-1">
        {(['run', 'rules', 'history', 'account'] as Tab[]).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`flex-1 rounded-md py-1.5 text-sm font-medium capitalize ${tab === t ? 'bg-white text-brand-700 shadow-sm' : 'text-gray-600'}`}
          >
            {t}
          </button>
        ))}
      </nav>

      <main className="flex-1 p-4">
        {tab === 'run' && <RunTab state={state} controller={controller} page={page} />}
        {tab === 'rules' && <RulesTab state={state} controller={controller} />}
        {tab === 'history' && <HistoryTab attempts={state.attempts} />}
        {tab === 'account' && <AccountTab sync={sync} state={syncState} />}
      </main>
    </div>
  );
}
