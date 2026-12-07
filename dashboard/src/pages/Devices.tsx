import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, type Device } from '../lib/api';
import { formatDateTime, timeAgo } from '../lib/format';

export function DevicesPage() {
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState<string | null>(null);
  const { data, isLoading } = useQuery({ queryKey: ['devices'], queryFn: () => api<Device[]>('GET', '/api/dashboard/devices'), refetchInterval: 30_000 });
  const revoke = useMutation({
    mutationFn: (id: string) => api('DELETE', `/api/dashboard/devices/${id}`),
    onSuccess: () => {
      setConfirming(null);
      void queryClient.invalidateQueries({ queryKey: ['devices'] });
      void queryClient.invalidateQueries({ queryKey: ['summary'] });
    },
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">Extensions</h1>
        <p className="mt-1 text-muted">Chrome extensions signed in to this account. Remove one to sign it out immediately.</p>
      </div>
      <section className="card">
        {isLoading && <p className="text-muted">Loading…</p>}
        {data?.length === 0 && <p className="text-muted">No extension connected yet. Open the extension, go to the Account tab and connect.</p>}
        <ul className="divide-y divide-line">
          {data?.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center gap-4 py-4">
              <div className="min-w-0 flex-1">
                <div className="font-medium">{d.name}</div>
                <div className="text-sm text-muted">
                  Connected {formatDateTime(d.createdAt)} · last seen {timeAgo(d.lastSeenAt)}
                  {d.lastMode ? ` · ${d.lastMode.replace('_', ' ')}` : ''}
                </div>
              </div>
              {confirming === d.id ? (
                <div className="flex items-center gap-2">
                  <span className="text-sm text-muted">Sign this extension out?</span>
                  <button className="btn-soft" onClick={() => setConfirming(null)}>
                    Cancel
                  </button>
                  <button className="btn bg-accent-600 text-white hover:bg-accent-700" disabled={revoke.isPending} onClick={() => revoke.mutate(d.id)}>
                    Remove
                  </button>
                </div>
              ) : (
                <button className="btn-soft" onClick={() => setConfirming(d.id)}>
                  Remove
                </button>
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
