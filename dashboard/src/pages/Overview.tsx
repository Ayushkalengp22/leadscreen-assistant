import { useQuery } from '@tanstack/react-query';
import { api, type SettingsDoc, type Summary } from '../lib/api';
import { Alerts, StatusCards } from '../components/StatusCards';
import { SeenLeads, SuccessfulLeads } from '../components/LeadLists';
import { RulesSummary } from '../components/RulesSummary';

export function OverviewPage() {
  // Poll so the bot status follows the extension's heartbeat.
  const summary = useQuery({ queryKey: ['summary'], queryFn: () => api<Summary>('GET', '/api/dashboard/summary'), refetchInterval: 30_000 });
  const settings = useQuery({ queryKey: ['settings'], queryFn: () => api<SettingsDoc>('GET', '/api/settings') });
  const s = summary.data;

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">{s?.user.name ?? ' '}</h1>
          <p className="mt-1 text-muted">
            {s
              ? !s.user.planActive
                ? 'The plan has expired. The extension cannot capture leads until it is renewed.'
                : s.bot.online
                  ? 'The extension is running.'
                  : 'The extension is not running. Keep Chrome open with IndiaMART BuyLeads and the side panel.'
              : 'Loading…'}
          </p>
        </div>
        <button className="btn-soft" onClick={() => void summary.refetch()}>
          ↻ Refresh
        </button>
      </div>

      {summary.error && <p className="rounded-2xl bg-red-50 px-6 py-4 text-red-900">Could not load the dashboard: {summary.error.message}</p>}
      {s && <Alerts s={s} />}
      {s && <StatusCards s={s} />}
      <SuccessfulLeads />
      <SeenLeads />
      {settings.data && <RulesSummary settings={settings.data} />}
    </div>
  );
}
