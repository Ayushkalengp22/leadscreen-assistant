import { useState, type ReactNode } from 'react';
import type { Day } from '../lib/api';
import { formatDay } from '../lib/format';

interface Props<L> {
  days: Day<L>[];
  unit: (n: number) => string;
  renderLead: (lead: L) => ReactNode;
  leadKey: (lead: L) => string;
  page: number;
  pageCount: number;
  onPage: (p: number) => void;
  empty: string;
  loading?: boolean;
}

/** Days as an accordion (newest first) with Previous / Next paging, like the LeadFlexAI lists. */
export function DayList<L>({ days, unit, renderLead, leadKey, page, pageCount, onPage, empty, loading }: Props<L>) {
  const [open, setOpen] = useState<string | null>(null);
  if (!loading && days.length === 0) return <p className="py-6 text-sm text-muted">{empty}</p>;
  return (
    <div className={loading ? 'opacity-60' : ''}>
      <ul className="divide-y divide-line">
        {days.map((d) => {
          const isOpen = open === d.day;
          return (
            <li key={d.day}>
              <button onClick={() => setOpen(isOpen ? null : d.day)} className="flex w-full items-center gap-3 rounded-xl px-2 py-3.5 text-left hover:bg-canvas">
                <span className={`text-muted transition ${isOpen ? 'rotate-90' : ''}`}>›</span>
                <span className="font-medium">{formatDay(d.day)}</span>
                <span className="ml-auto text-sm text-muted">
                  <b className="text-ink">{d.count}</b> {unit(d.count)}
                </span>
              </button>
              {isOpen && (
                <ul className="mb-3 ml-7 space-y-2">
                  {d.leads.map((l) => (
                    <li key={leadKey(l)}>{renderLead(l)}</li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
      <div className="mt-4 flex items-center justify-between">
        <span className="text-sm text-muted">
          Page <b className="text-ink">{page}</b> of <b className="text-ink">{pageCount}</b>
        </span>
        <div className="flex gap-2">
          <button className="btn-soft" disabled={page <= 1} onClick={() => onPage(page - 1)}>
            Previous
          </button>
          <button className="btn-soft" disabled={page >= pageCount} onClick={() => onPage(page + 1)}>
            Next
          </button>
        </div>
      </div>
    </div>
  );
}
