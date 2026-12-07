import { useEffect, useState, type ReactNode } from 'react';
import { parseKeywordList, type ContactChannel, type Rules } from '@bla/shared';
import defaultKeywords from '../../../../data/positive-keywords.txt?raw';
import type { Controller, RunState } from '../controller';

const UNITS = ['box', 'strip', 'piece', 'tablet', 'capsule', 'vial', 'bottle', 'pack', 'kg', 'gram'];
const CHANNELS: ContactChannel[] = ['mobile', 'email', 'whatsapp'];

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="text-sm font-medium">{label}</span>
      {hint && <span className="block text-xs text-gray-500">{hint}</span>}
      <div className="mt-1">{children}</div>
    </label>
  );
}

const input = 'w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm';

/** A textarea that edits a list, parsed when focus leaves it. */
function ListBox({ value, onSave, rows = 4, placeholder }: { value: string[]; onSave: (v: string[]) => void; rows?: number; placeholder?: string }) {
  const [text, setText] = useState(value.join('\n'));
  useEffect(() => setText(value.join('\n')), [value]);
  return (
    <textarea
      rows={rows}
      value={text}
      placeholder={placeholder}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => onSave(parseKeywordList(text))}
      className={`${input} font-mono text-xs`}
    />
  );
}

export function RulesTab({ state, controller }: { state: RunState; controller: Controller }) {
  const { rules, limits } = state;
  const locked = state.mode === 'capture' || state.mode === 'awaiting_review';
  const save = (patch: Partial<Rules>) => void controller.saveRules({ ...rules, ...patch });

  const importFile = async (file: File) => {
    const list = parseKeywordList(await file.text());
    save({ positiveKeywords: parseKeywordList([...rules.positiveKeywords, ...list].join('\n')) });
  };

  return (
    <fieldset disabled={locked} className="space-y-4 disabled:opacity-60">
      {locked && <p className="text-xs text-amber-800">Stop the capture run to change rules.</p>}

      <Field label={`Product keywords (${rules.positiveKeywords.length})`} hint="One per line. Matched against the lead title and category only.">
        <ListBox value={rules.positiveKeywords} onSave={(v) => save({ positiveKeywords: v })} rows={6} placeholder="Imatinib&#10;Modafinil" />
        <div className="mt-1 flex gap-3 text-xs">
          <button type="button" className="text-brand-700 underline" onClick={() => save({ positiveKeywords: parseKeywordList(defaultKeywords) })}>
            Load sample list ({parseKeywordList(defaultKeywords).length})
          </button>
          <label className="cursor-pointer text-brand-700 underline">
            Import .txt/.csv
            <input type="file" accept=".txt,.csv" className="hidden" onChange={(e) => e.target.files?.[0] && void importFile(e.target.files[0])} />
          </label>
          {rules.positiveKeywords.length > 0 && (
            <button type="button" className="text-gray-500 underline" onClick={() => save({ positiveKeywords: [] })}>
              Clear
            </button>
          )}
        </div>
      </Field>

      <Field label={`Negative keywords (${rules.negativeKeywords.length})`} hint="A lead containing any of these is skipped.">
        <ListBox value={rules.negativeKeywords} onSave={(v) => save({ negativeKeywords: v })} rows={3} placeholder="Peptides&#10;Creams" />
      </Field>

      <Field label="Countries / locations" hint="Comma separated. Leave blank to allow all.">
        <ListBox value={rules.countries} onSave={(v) => save({ countries: v })} rows={2} placeholder="USA, Canada, Australia" />
      </Field>

      <div>
        <label className="flex items-center gap-2 text-sm font-medium">
          <input
            type="checkbox"
            checked={rules.minQuantity.enabled}
            onChange={(e) => save({ minQuantity: { ...rules.minQuantity, enabled: e.target.checked } })}
          />
          Minimum quantity
        </label>
        {rules.minQuantity.enabled && (
          <>
            <div className="mt-1 flex gap-2">
              <input
                type="number"
                min={0}
                value={rules.minQuantity.value}
                onChange={(e) => save({ minQuantity: { ...rules.minQuantity, value: Number(e.target.value) || 0 } })}
                className={input}
              />
              <select
                value={rules.minQuantity.unit ?? ''}
                onChange={(e) => save({ minQuantity: { ...rules.minQuantity, unit: e.target.value || null } })}
                className={input}
              >
                <option value="">Any unit</option>
                {UNITS.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </div>
            <p className="mt-1 text-xs text-gray-500">Units are not converted. Leads with no readable quantity, or a different unit, are skipped.</p>
          </>
        )}
      </div>

      <label className="flex items-center gap-2 text-sm font-medium">
        <input
          type="checkbox"
          checked={rules.excludeIntents.enabled}
          onChange={(e) => save({ excludeIntents: { ...rules.excludeIntents, enabled: e.target.checked } })}
        />
        Exclude personal, retail and sample use
      </label>

      <Field label="Contact availability" hint="Shown icons only. This does not verify the contact details.">
        <select value={rules.contact.mode} onChange={(e) => save({ contact: { ...rules.contact, mode: e.target.value as Rules['contact']['mode'] } })} className={input}>
          <option value="off">Don't filter</option>
          <option value="any">At least one of</option>
          <option value="all">All of</option>
        </select>
        {rules.contact.mode !== 'off' && (
          <div className="mt-2 flex gap-4 text-sm">
            {CHANNELS.map((c) => (
              <label key={c} className="flex items-center gap-1.5 capitalize">
                <input
                  type="checkbox"
                  checked={rules.contact.channels.includes(c)}
                  onChange={(e) =>
                    save({
                      contact: {
                        ...rules.contact,
                        channels: e.target.checked ? [...rules.contact.channels, c] : rules.contact.channels.filter((x) => x !== c),
                      },
                    })
                  }
                />
                {c}
              </label>
            ))}
          </div>
        )}
      </Field>

      <Field label="Maximum lead age (minutes)" hint="Blank = no limit. Based on the age shown on the card.">
        <input
          type="number"
          min={0}
          value={rules.maxAgeMinutes ?? ''}
          onChange={(e) => save({ maxAgeMinutes: e.target.value === '' ? null : Math.max(0, Number(e.target.value)) })}
          className={input}
        />
      </Field>

      <hr className="border-gray-200" />

      <div className="grid grid-cols-2 gap-2">
        <Field label="Daily attempt limit">
          <input
            type="number"
            min={0}
            value={limits.dailyAttemptLimit}
            onChange={(e) => void controller.saveLimits({ ...limits, dailyAttemptLimit: Math.max(0, Number(e.target.value) || 0) })}
            className={input}
          />
        </Field>
        <Field label="7-day maximum" hint="Capped at 25">
          <input
            type="number"
            min={0}
            max={25}
            value={limits.weeklyMax}
            onChange={(e) => void controller.saveLimits({ ...limits, weeklyMax: Number(e.target.value) || 0 })}
            className={input}
          />
        </Field>
      </div>
    </fieldset>
  );
}
