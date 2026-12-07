import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { SettingsDoc } from '../lib/api';

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between border-b border-line py-3 text-sm last:border-0">
      <span className="text-muted">{label}</span>
      <span className="font-medium">{value}</span>
    </div>
  );
}

function CopyButton({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      className="btn-soft px-3 py-1 text-xs"
      onClick={() => void navigator.clipboard.writeText(text).then(() => {
        setDone(true);
        setTimeout(() => setDone(false), 1500);
      })}
    >
      {done ? 'Copied' : 'Copy'}
    </button>
  );
}

export function RulesSummary({ settings }: { settings: SettingsDoc }) {
  const { rules, limits } = settings;
  const [q, setQ] = useState('');
  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return needle ? rules.positiveKeywords.filter((k) => k.toLowerCase().includes(needle)) : rules.positiveKeywords;
  }, [q, rules.positiveKeywords]);

  const contact =
    rules.contact.mode === 'off' || rules.contact.channels.length === 0
      ? 'Any'
      : `${rules.contact.mode === 'all' ? 'All of' : 'One of'} ${rules.contact.channels.join(', ')}`;

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section className="card">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-lg font-semibold">Lead filters</h2>
          <Link to="/rules" className="text-sm font-medium text-brand-600 hover:underline">
            Edit
          </Link>
        </div>
        <Row label="Daily attempt limit" value={String(limits.dailyAttemptLimit)} />
        <Row label="7-day maximum" value={String(limits.weeklyMax)} />
        <Row label="Contact shown" value={contact} />
        <Row label="Exclude personal / retail / sample" value={rules.excludeIntents.enabled ? 'Yes' : 'No'} />
        <Row
          label="Minimum quantity"
          value={rules.minQuantity.enabled ? `${rules.minQuantity.value} ${rules.minQuantity.unit ?? '(any unit)'}` : 'Off'}
        />
        <Row label="Maximum lead age" value={rules.maxAgeMinutes === null ? 'No limit' : `${rules.maxAgeMinutes} min`} />
        <Row label="Countries" value={rules.countries.length ? rules.countries.join(', ') : 'All'} />
      </section>

      <section className="card flex flex-col">
        <div className="mb-3 flex items-center gap-2">
          <h2 className="text-lg font-semibold">Keywords</h2>
          <span className="text-sm text-muted">{rules.positiveKeywords.length} active</span>
          <span className="ml-auto" />
          <CopyButton text={rules.positiveKeywords.join('\n')} />
        </div>
        <input className="input rounded-full bg-canvas" placeholder="Search keywords" value={q} onChange={(e) => setQ(e.target.value)} />
        <ul className="mt-3 max-h-64 flex-1 overflow-y-auto pr-1 text-sm">
          {shown.slice(0, 300).map((k) => (
            <li key={k} className="border-b border-line py-2 last:border-0">
              {k}
            </li>
          ))}
          {shown.length === 0 && <li className="py-2 text-muted">No keywords{q ? ' match' : ' yet'}.</li>}
          {shown.length > 300 && <li className="py-2 text-muted">…and {shown.length - 300} more. Search to narrow down.</li>}
        </ul>
        <div className="mt-4 flex items-center gap-2">
          <h3 className="font-semibold">Negative keywords</h3>
          <span className="text-sm text-muted">{rules.negativeKeywords.length}</span>
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          {rules.negativeKeywords.length === 0 && <span className="text-sm text-muted">None</span>}
          {rules.negativeKeywords.map((k) => (
            <span key={k} className="rounded-full bg-canvas px-3 py-1 text-sm">
              {k}
            </span>
          ))}
        </div>
      </section>
    </div>
  );
}
