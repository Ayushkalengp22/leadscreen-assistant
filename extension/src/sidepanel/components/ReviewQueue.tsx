import type { Attempt } from '@bla/shared';

export const LEAD_MANAGER_URL = __DEV__ ? 'http://localhost:5555/lead-manager.html' : 'https://seller.indiamart.com/messagecentre/';

interface Props {
  pending: Attempt[];
  onReview: (id: string, status: 'confirmed' | 'not_captured') => void;
}

/** Unreviewed attempts. Capture stays paused until each one is marked. */
export function ReviewQueue({ pending, onReview }: Props) {
  if (pending.length === 0) return null;
  return (
    <section className="mx-4 mt-3 space-y-2 rounded-lg border border-accent-600/30 bg-pink-50 p-3">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-accent-700">Review in Lead Manager</h2>
        <a href={LEAD_MANAGER_URL} target="_blank" rel="noreferrer" className="text-xs font-medium text-accent-700 underline">
          Open Lead Manager ↗
        </a>
      </div>
      {pending.map((a) => (
        <div key={a.id} className="rounded-md bg-white p-2.5">
          <div className="text-sm font-medium">{a.title}</div>
          <div className="text-xs text-gray-500">Clicked {new Date(a.at).toLocaleString()}</div>
          <p className="mt-1 text-xs text-gray-600">Is this buyer now in Lead Manager?</p>
          <div className="mt-2 flex gap-2">
            <button onClick={() => onReview(a.id, 'confirmed')} className="flex-1 rounded-md bg-green-600 py-1.5 text-xs font-semibold text-white">
              Yes, captured
            </button>
            <button onClick={() => onReview(a.id, 'not_captured')} className="flex-1 rounded-md border border-gray-300 bg-white py-1.5 text-xs font-semibold">
              No, not captured
            </button>
          </div>
        </div>
      ))}
    </section>
  );
}
