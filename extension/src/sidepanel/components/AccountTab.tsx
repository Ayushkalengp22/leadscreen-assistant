import { useState, type FormEvent } from 'react';
import type { Sync, SyncState } from '../sync';

const input = 'w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm';

export function AccountTab({ sync, state }: { sync: Sync; state: SyncState }) {
  const [apiUrl, setApiUrl] = useState(__API_URL__);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  if (!state.account) {
    const submit = (e: FormEvent) => {
      e.preventDefault();
      void sync.connect(apiUrl, email, password).then(() => setPassword(''));
    };
    return (
      <form onSubmit={submit} className="space-y-3">
        <p className="text-sm text-gray-600">
          Connect to your dashboard account to keep lead history, share rules with the dashboard and see the bot status online. The
          extension also works without connecting.
        </p>
        <label className="block">
          <span className="text-sm font-medium">Server</span>
          <input className={input} value={apiUrl} onChange={(e) => setApiUrl(e.target.value)} placeholder="https://api.example.com" required />
        </label>
        <label className="block">
          <span className="text-sm font-medium">Email</span>
          <input className={input} type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" required />
        </label>
        <label className="block">
          <span className="text-sm font-medium">Password</span>
          <input className={input} type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
        </label>
        {state.error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{state.error}</p>}
        <button disabled={state.busy} className="w-full rounded-lg bg-brand-700 py-2.5 font-semibold text-white disabled:opacity-50">
          {state.busy ? 'Connecting…' : 'Connect'}
        </button>
      </form>
    );
  }

  const { user, apiUrl: server } = state.account;
  const expired = user.planExpiresAt && new Date(user.planExpiresAt).getTime() < Date.now();
  return (
    <div className="space-y-3">
      <div className="rounded-lg bg-white p-3 shadow-sm">
        <div className="font-semibold">{user.name}</div>
        <div className="text-sm text-gray-600">{user.email}</div>
        <div className="mt-1 text-xs text-gray-500">{server}</div>
        <div className={`mt-2 text-sm ${expired ? 'font-semibold text-accent-700' : 'text-gray-700'}`}>
          Plan: {user.planExpiresAt ? `${expired ? 'expired' : 'valid until'} ${new Date(user.planExpiresAt).toLocaleDateString()}` : 'no expiry'}
        </div>
      </div>

      <div className="rounded-lg bg-white p-3 text-sm shadow-sm">
        <div className="flex justify-between">
          <span className="text-gray-600">Last sync</span>
          <span>{state.lastSyncAt ? new Date(state.lastSyncAt).toLocaleTimeString() : 'never'}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-gray-600">Waiting to upload</span>
          <span>{state.pending}</span>
        </div>
      </div>

      {state.error && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">{state.error}</p>}

      <div className="flex gap-2">
        <button onClick={() => void sync.pull()} className="flex-1 rounded-lg border border-brand-600 py-2 text-sm font-semibold text-brand-700">
          Sync now
        </button>
        <button onClick={() => void sync.disconnect()} className="flex-1 rounded-lg border border-gray-300 py-2 text-sm font-semibold text-gray-700">
          Disconnect
        </button>
      </div>
    </div>
  );
}
