import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { parseKeywordList, type ContactChannel, type Limits, type Rules } from '@bla/shared';
import { api, ApiError, type SettingsDoc } from '../lib/api';
import { formatDateTime } from '../lib/format';

const UNITS = ['box', 'strip', 'piece', 'tablet', 'capsule', 'vial', 'bottle', 'pack', 'kg', 'gram'];
const CHANNELS: ContactChannel[] = ['mobile', 'email', 'whatsapp'];

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="card space-y-3">
      <div>
        <h2 className="text-lg font-semibold">{title}</h2>
        {hint && <p className="text-sm text-muted">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

/** A list edited as text: one item per line (commas also split). */
function ListEditor({ value, onChange, rows, placeholder }: { value: string[]; onChange: (v: string[]) => void; rows: number; placeholder: string }) {
  const [text, setText] = useState(value.join('\n'));
  useEffect(() => setText(value.join('\n')), [value]);
  return (
    <textarea
      className="input font-mono text-xs leading-5"
      rows={rows}
      value={text}
      placeholder={placeholder}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => onChange(parseKeywordList(text))}
    />
  );
}

export function RulesPage() {
  const queryClient = useQueryClient();
  const { data, error } = useQuery({ queryKey: ['settings'], queryFn: () => api<SettingsDoc>('GET', '/api/settings') });
  const [rules, setRules] = useState<Rules | null>(null);
  const [limits, setLimits] = useState<Limits | null>(null);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'warn' | 'error'; text: string } | null>(null);

  // Load the server copy into the form (initially, and after a save or a conflict).
  useEffect(() => {
    if (data) {
      setRules(data.rules);
      setLimits(data.limits);
    }
  }, [data]);

  const dirty = useMemo(
    () => !!data && !!rules && !!limits && JSON.stringify({ r: data.rules, l: data.limits }) !== JSON.stringify({ r: rules, l: limits }),
    [data, rules, limits],
  );

  const save = useMutation({
    mutationFn: () => api<SettingsDoc>('PUT', '/api/settings', { rules, limits, version: data!.version }),
    onSuccess: (saved) => {
      queryClient.setQueryData(['settings'], saved);
      setNotice({ tone: 'ok', text: 'Saved. The extension picks this up within 2 minutes, or right away with "Sync now".' });
    },
    onError: (e) => {
      if (e instanceof ApiError && e.status === 409) {
        queryClient.setQueryData(['settings'], (e.body as { current: SettingsDoc }).current);
        setNotice({ tone: 'warn', text: 'The rules were changed from the extension while you were editing. The latest version is loaded; please redo your change.' });
      } else {
        setNotice({ tone: 'error', text: e instanceof Error ? e.message : 'Save failed' });
      }
    },
  });

  if (error) return <p className="rounded-2xl bg-red-50 px-6 py-4 text-red-900">Could not load rules: {error.message}</p>;
  if (!rules || !limits || !data) return <p className="text-muted">Loading…</p>;

  const set = (patch: Partial<Rules>) => {
    setRules({ ...rules, ...patch });
    setNotice(null);
  };

  const importFile = async (file: File) => {
    const added = parseKeywordList(await file.text());
    set({ positiveKeywords: parseKeywordList([...rules.positiveKeywords, ...added].join('\n')) });
    setNotice({ tone: 'ok', text: `Imported ${added.length} keywords (duplicates skipped). Press Save to apply.` });
  };

  return (
    <div className="space-y-6 pb-24">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">Rules &amp; keywords</h1>
        <p className="mt-1 text-muted">
          Shared with the extension. Last saved {data.updatedAt ? formatDateTime(data.updatedAt) : 'never'} · version {data.version}
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Section title={`Product keywords (${rules.positiveKeywords.length})`} hint="One per line. Matched as whole words against the lead title and category only.">
          <ListEditor value={rules.positiveKeywords} onChange={(v) => set({ positiveKeywords: v })} rows={16} placeholder={'Imatinib\nModafinil'} />
          <label className="btn-soft inline-block cursor-pointer">
            Import .txt / .csv
            <input type="file" accept=".txt,.csv" className="hidden" onChange={(e) => e.target.files?.[0] && void importFile(e.target.files[0])} />
          </label>
        </Section>

        <div className="space-y-6">
          <Section title={`Negative keywords (${rules.negativeKeywords.length})`} hint="A lead whose title or category contains any of these is skipped. Word order matters.">
            <ListEditor value={rules.negativeKeywords} onChange={(v) => set({ negativeKeywords: v })} rows={5} placeholder={'Peptides\nCreams'} />
          </Section>
          <Section title="Countries" hint="Leave empty to allow every location.">
            <ListEditor value={rules.countries} onChange={(v) => set({ countries: v })} rows={3} placeholder="USA, Canada, Australia" />
          </Section>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Section title="Buyer and enquiry">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={rules.excludeIntents.enabled} onChange={(e) => set({ excludeIntents: { ...rules.excludeIntents, enabled: e.target.checked } })} />
            Exclude enquiries marked for personal, retail or sample use
          </label>

          <div className="space-y-2">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={rules.minQuantity.enabled} onChange={(e) => set({ minQuantity: { ...rules.minQuantity, enabled: e.target.checked } })} />
              Minimum quantity
            </label>
            {rules.minQuantity.enabled && (
              <div className="flex gap-2">
                <input
                  type="number"
                  min={0}
                  className="input"
                  value={rules.minQuantity.value}
                  onChange={(e) => set({ minQuantity: { ...rules.minQuantity, value: Number(e.target.value) || 0 } })}
                />
                <select className="input" value={rules.minQuantity.unit ?? ''} onChange={(e) => set({ minQuantity: { ...rules.minQuantity, unit: e.target.value || null } })}>
                  <option value="">Any unit</option>
                  {UNITS.map((u) => (
                    <option key={u}>{u}</option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="space-y-2">
            <span className="text-sm font-medium">Contact shown on the card</span>
            <select className="input" value={rules.contact.mode} onChange={(e) => set({ contact: { ...rules.contact, mode: e.target.value as Rules['contact']['mode'] } })}>
              <option value="off">Don&apos;t filter</option>
              <option value="any">At least one of</option>
              <option value="all">All of</option>
            </select>
            {rules.contact.mode !== 'off' && (
              <div className="flex gap-5 text-sm">
                {CHANNELS.map((c) => (
                  <label key={c} className="flex items-center gap-1.5 capitalize">
                    <input
                      type="checkbox"
                      checked={rules.contact.channels.includes(c)}
                      onChange={(e) =>
                        set({ contact: { ...rules.contact, channels: e.target.checked ? [...rules.contact.channels, c] : rules.contact.channels.filter((x) => x !== c) } })
                      }
                    />
                    {c}
                  </label>
                ))}
              </div>
            )}
          </div>

          <label className="block space-y-1">
            <span className="text-sm font-medium">Maximum lead age (minutes)</span>
            <input
              type="number"
              min={0}
              className="input"
              placeholder="No limit"
              value={rules.maxAgeMinutes ?? ''}
              onChange={(e) => set({ maxAgeMinutes: e.target.value === '' ? null : Math.max(0, Number(e.target.value)) })}
            />
          </label>
        </Section>

        <Section title="Credit limits" hint="The extension enforces these locally. Check the real BuyLead balance in IndiaMART before each run.">
          <label className="block space-y-1">
            <span className="text-sm font-medium">Daily attempt limit</span>
            <input
              type="number"
              min={0}
              max={100}
              className="input"
              value={limits.dailyAttemptLimit}
              onChange={(e) => {
                setLimits({ ...limits, dailyAttemptLimit: Math.max(0, Math.min(100, Number(e.target.value) || 0)) });
                setNotice(null);
              }}
            />
          </label>
          <label className="block space-y-1">
            <span className="text-sm font-medium">Maximum in any 7 days (25 or less)</span>
            <input
              type="number"
              min={0}
              max={25}
              className="input"
              value={limits.weeklyMax}
              onChange={(e) => {
                setLimits({ ...limits, weeklyMax: Math.max(0, Math.min(25, Number(e.target.value) || 0)) });
                setNotice(null);
              }}
            />
          </label>
          <p className="text-sm text-muted">Credits for each run are entered in the extension when the run starts.</p>
        </Section>
      </div>

      {/* Sticky save bar */}
      <div className="fixed inset-x-0 bottom-0 border-t border-line bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center gap-4 px-6 py-3">
          {notice ? (
            <span className={`text-sm ${notice.tone === 'ok' ? 'text-green-700' : notice.tone === 'warn' ? 'text-amber-800' : 'text-red-700'}`}>{notice.text}</span>
          ) : (
            <span className="text-sm text-muted">{dirty ? 'You have unsaved changes.' : 'All changes saved.'}</span>
          )}
          <div className="ml-auto flex gap-2">
            <button
              className="btn-soft"
              disabled={!dirty || save.isPending}
              onClick={() => {
                setRules(data.rules);
                setLimits(data.limits);
                setNotice(null);
              }}
            >
              Discard
            </button>
            <button className="btn-primary" disabled={!dirty || save.isPending} onClick={() => save.mutate()}>
              {save.isPending ? 'Saving…' : 'Save'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
