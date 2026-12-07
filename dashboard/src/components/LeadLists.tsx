import { useEffect, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api, query, SEEN_FILTERS, type Paged, type SeenFilter, type SeenLead, type SuccessfulLead } from '../lib/api';
import { formatTime } from '../lib/format';
import { DayList } from './DayList';

function useDebounced<T>(value: T, ms = 300): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <div className="relative max-w-md">
      <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted">⌕</span>
      <input className="input rounded-full bg-canvas pl-9" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
    </div>
  );
}

export function SuccessfulLeads() {
  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const dq = useDebounced(q);
  useEffect(() => setPage(1), [dq]);
  const { data, isFetching } = useQuery({
    queryKey: ['successful', page, dq],
    queryFn: () => api<Paged<SuccessfulLead>>('GET', `/api/dashboard/successful${query({ page, q: dq })}`),
    placeholderData: keepPreviousData,
  });
  return (
    <section className="card space-y-4">
      <h2 className="text-lg font-semibold">
        Successful Leads <span className="text-sm font-normal text-muted">Leads captured and confirmed in Lead Manager, by day</span>
      </h2>
      <SearchBox value={q} onChange={setQ} placeholder="Search by title or date (2026-11-30)" />
      <DayList
        days={data?.days ?? []}
        page={data?.page ?? 1}
        pageCount={data?.pageCount ?? 1}
        onPage={setPage}
        loading={isFetching}
        unit={(n) => (n === 1 ? 'lead' : 'leads')}
        empty={dq ? 'No captured leads match this search.' : 'No captured leads yet.'}
        leadKey={(l) => l.id}
        renderLead={(l) => (
          <div className="flex items-center justify-between rounded-xl bg-canvas px-4 py-2.5 text-sm">
            <span className="font-medium">{l.title}</span>
            <span className="text-muted">{formatTime(l.at)}</span>
          </div>
        )}
      />
    </section>
  );
}

const FILTER_LABEL: Record<SeenFilter, string> = {
  matched: 'Matched keywords',
  unmatched: 'No matched keywords',
  mobile: 'Mobile number',
  email: 'Email',
  whatsapp: 'WhatsApp',
  clicked: 'Clicked',
};
const CONTACT_ICON = { mobile: '📱', email: '✉️', whatsapp: '💬' } as const;

function SeenRow({ l }: { l: SeenLead }) {
  return (
    <div className="rounded-xl bg-canvas px-4 py-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`rounded-md px-1.5 py-0.5 text-[11px] font-bold uppercase ${l.decision === 'match' ? 'bg-green-100 text-green-800' : 'bg-white text-muted'}`}>
          {l.decision}
        </span>
        {l.clicked && <span className="rounded-md bg-brand-100 px-1.5 py-0.5 text-[11px] font-bold uppercase text-brand-700">clicked</span>}
        <span className="font-medium">{l.title}</span>
        <span className="ml-auto text-muted">{formatTime(l.firstSeenAt)}</span>
      </div>
      <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-muted">
        {l.country && <span>{l.country}</span>}
        {l.quantityText && <span>Qty {l.quantityText}</span>}
        {l.intent && <span>{l.intent}</span>}
        {l.contacts.length > 0 && <span title={l.contacts.join(', ')}>{l.contacts.map((c) => CONTACT_ICON[c]).join(' ')}</span>}
      </div>
      {l.matchedKeywords.length > 0 && <div className="mt-1 text-green-700">Keyword: {l.matchedKeywords.join(', ')}</div>}
      {l.decision === 'skip' && l.reasons.length > 0 && <div className="mt-1 text-muted">Skipped: {l.reasons.join(' · ')}</div>}
    </div>
  );
}

export function SeenLeads() {
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState<SeenFilter[]>([]);
  const [q, setQ] = useState('');
  const dq = useDebounced(q);
  useEffect(() => setPage(1), [dq, filters]);

  const toggle = (f: SeenFilter) =>
    setFilters((cur) => {
      if (cur.includes(f)) return cur.filter((x) => x !== f);
      // Matched and unmatched exclude each other.
      const opposite: SeenFilter | null = f === 'matched' ? 'unmatched' : f === 'unmatched' ? 'matched' : null;
      return [...cur.filter((x) => x !== opposite), f];
    });

  const { data, isFetching, refetch } = useQuery({
    queryKey: ['seen', page, filters, dq],
    queryFn: () => api<Paged<SeenLead>>('GET', `/api/dashboard/seen${query({ page, q: dq, filters })}`),
    placeholderData: keepPreviousData,
  });

  return (
    <section className="card space-y-4">
      <div className="flex items-center">
        <h2 className="text-lg font-semibold">
          Seen Leads <span className="text-sm font-normal text-muted">Every lead the extension checked on your BuyLeads page</span>
        </h2>
        <button onClick={() => void refetch()} className="btn-soft ml-auto" title="Refresh">
          ↻ Refresh
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {SEEN_FILTERS.map((f, i) => (
          <span key={f} className="contents">
            {(i === 2 || i === 5) && <span className="mx-1 h-6 w-px bg-line" />}
            <button onClick={() => toggle(f)} className={`chip ${filters.includes(f) ? 'chip-on' : ''}`}>
              {FILTER_LABEL[f]}
            </button>
          </span>
        ))}
      </div>
      <SearchBox value={q} onChange={setQ} placeholder="Search by product title" />
      <DayList
        days={data?.days ?? []}
        page={data?.page ?? 1}
        pageCount={data?.pageCount ?? 1}
        onPage={setPage}
        loading={isFetching}
        unit={() => 'seen'}
        empty={filters.length || dq ? 'No leads match these filters.' : 'No leads seen yet. Run Preview or Capture in the extension.'}
        leadKey={(l) => l.id}
        renderLead={(l) => <SeenRow l={l} />}
      />
    </section>
  );
}
