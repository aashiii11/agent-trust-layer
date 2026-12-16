'use client';

import { useRouter } from 'next/navigation';
import { useState, useSyncExternalStore } from 'react';
import {
  getAdminTokenServerSnapshot,
  getAdminTokenSnapshot,
  setStoredAdminToken,
  subscribeAdminToken,
} from '../lib/admin-token-store';
import { formatUtcDateTime } from '../lib/format';
import { CredentialStatusBadge } from './Badges';

export interface CredentialEventItem {
  id: string;
  eventType: 'rotated' | 'expiry_set' | string;
  previousExpiresAt: string | null;
  newExpiresAt: string | null;
  note: string | null;
  createdAt: string;
}

export function AgentCredentialsClient({
  agentId,
  credentialExpiresAt,
  initialNowMs,
  events,
}: {
  agentId: string;
  credentialExpiresAt: string | null;
  initialNowMs: number;
  events: CredentialEventItem[];
}) {
  const router = useRouter();
  const adminToken = useSyncExternalStore(
    subscribeAdminToken,
    getAdminTokenSnapshot,
    getAdminTokenServerSnapshot,
  );
  const [days, setDays] = useState('90');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rotatedKey, setRotatedKey] = useState<{
    apiKey: string;
    expiresAt: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  async function handleRotate() {
    setError(null);
    setCopied(false);

    const parsedDays = Number(days);
    if (!Number.isFinite(parsedDays) || parsedDays < 1 || parsedDays > 365) {
      setError('Expires in days must be between 1 and 365.');
      return;
    }

    setBusy(true);
    try {
      const res = await fetch(`/api/agents/${agentId}/credential`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(adminToken ? { 'x-admin-token': adminToken } : {}),
        },
        body: JSON.stringify({
          action: 'rotate',
          expiresInDays: parsedDays,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 401) {
          setError('Unauthorized (401): enter a valid Admin token.');
        } else {
          setError(data.error ?? `Rotation failed with HTTP ${res.status}.`);
        }
        return;
      }

      setRotatedKey({
        apiKey: data.apiKey,
        expiresAt: data.expiresAt,
      });
      router.refresh();
    } catch {
      setError('Network error while rotating API key.');
    } finally {
      setBusy(false);
    }
  }

  async function handleCopy() {
    if (!rotatedKey) return;
    try {
      await navigator.clipboard.writeText(rotatedKey.apiKey);
      setCopied(true);
    } catch {
      setError('Could not access clipboard.');
    }
  }

  return (
    <section className="rounded-xl border border-zinc-200 bg-white p-5 space-y-4 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-zinc-900">Credentials</h2>
          <p className="mt-0.5 text-xs text-zinc-600">
            Expiry:{' '}
            {credentialExpiresAt
              ? formatUtcDateTime(credentialExpiresAt)
              : 'none'}
          </p>
        </div>
        <CredentialStatusBadge
          expiresAt={credentialExpiresAt}
          nowMs={initialNowMs}
        />
      </div>

      <div className="flex flex-col gap-3 rounded-md border border-zinc-200 bg-zinc-50 p-3 sm:flex-row sm:items-end">
        <div className="flex-1">
          <label
            htmlFor="agent-admin-token"
            className="block text-xs font-medium text-zinc-600"
          >
            Admin token (sessionStorage)
          </label>
          <input
            id="agent-admin-token"
            type="password"
            value={adminToken}
            onChange={(e) => setStoredAdminToken(e.target.value)}
            placeholder="Enter ADMIN_TOKEN to rotate API key"
            className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm text-zinc-900"
          />
        </div>
        <div className="w-full sm:w-36">
          <label
            htmlFor="rotate-days"
            className="block text-xs font-medium text-zinc-600"
          >
            Expires in (days)
          </label>
          <input
            id="rotate-days"
            type="number"
            min={1}
            max={365}
            value={days}
            onChange={(e) => setDays(e.target.value)}
            className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm text-zinc-900"
          />
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleRotate()}
          className="rounded-md bg-zinc-900 px-4 py-1.5 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
        >
          {busy ? 'Rotating...' : 'Rotate API key'}
        </button>
      </div>

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </div>
      )}

      {rotatedKey && (
        <div className="rounded-md border border-amber-300 bg-amber-50 p-4 space-y-2">
          <div className="text-xs font-semibold uppercase tracking-wide text-amber-900">
            Copy it now - it will not be shown again
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <code className="flex-1 overflow-x-auto rounded border border-amber-200 bg-white px-3 py-1.5 font-mono text-xs text-zinc-900">
              {rotatedKey.apiKey}
            </code>
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="rounded-md border border-amber-300 bg-white px-3 py-1.5 text-xs font-medium text-amber-900 hover:bg-amber-100"
            >
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
          <div className="text-xs text-amber-800">
            New expiry: {formatUtcDateTime(rotatedKey.expiresAt)}
          </div>
        </div>
      )}

      <div>
        <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
          Rotation history ({events.length})
        </h3>
        {events.length === 0 ? (
          <p className="mt-2 text-xs text-zinc-500">
            No credential rotation or expiry events recorded yet.
          </p>
        ) : (
          <ul className="mt-2 divide-y divide-zinc-100 rounded-md border border-zinc-200 text-xs">
            {events.map((ev) => (
              <li
                key={ev.id}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
              >
                <div className="space-y-0.5">
                  <span className="font-mono font-medium text-zinc-900">
                    {ev.eventType}
                  </span>{' '}
                  <span className="text-zinc-600">
                    ({ev.previousExpiresAt
                      ? formatUtcDateTime(ev.previousExpiresAt)
                      : 'none'}{' '}
                    &rarr;{' '}
                    {ev.newExpiresAt
                      ? formatUtcDateTime(ev.newExpiresAt)
                      : 'none'}
                    )
                  </span>
                  {ev.note && (
                    <div className="text-zinc-600">Note: {ev.note}</div>
                  )}
                </div>
                <span className="text-zinc-500">
                  {formatUtcDateTime(ev.createdAt)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
