'use client';

import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import {
  getAdminTokenServerSnapshot,
  getAdminTokenSnapshot,
  setStoredAdminToken,
  subscribeAdminToken,
} from '../lib/admin-token-store';
import { formatCompactParams, formatUtcDateTime } from '../lib/format';
import { StatusBadge } from './Badges';

type ApprovalTab = 'pending' | 'approved' | 'rejected';

interface ApprovalItem {
  id: string;
  attemptId: string;
  status: ApprovalTab;
  reviewedBy: string | null;
  reviewedAt: string | null;
  note: string | null;
  agentName: string;
  tool: string;
  action: string;
  params: unknown;
  explanation: string;
  createdAt: string;
}

export function ApprovalsClient() {
  const adminToken = useSyncExternalStore(
    subscribeAdminToken,
    getAdminTokenSnapshot,
    getAdminTokenServerSnapshot,
  );
  const [activeTab, setActiveTab] = useState<ApprovalTab>('pending');
  const [items, setItems] = useState<ApprovalItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [reviewers, setReviewers] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [actingId, setActingId] = useState<string | null>(null);

  const loadApprovals = useCallback(
    async (tab: ApprovalTab, token: string) => {
      if (!token.trim()) {
        setItems([]);
        return;
      }

      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/approvals?status=${tab}`, {
          headers: { 'x-admin-token': token },
          cache: 'no-store',
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          if (res.status === 401) {
            setError('Unauthorized (401): wrong or missing Admin token.');
          } else {
            setError(data.error ?? `Failed to load approvals (${res.status}).`);
          }
          setItems([]);
          return;
        }
        setItems(Array.isArray(data.approvals) ? data.approvals : []);
      } catch {
        setError('Network error while loading approvals.');
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (!adminToken.trim()) {
      return;
    }
    let cancelled = false;
    fetch(`/api/approvals?status=${activeTab}`, {
      headers: { 'x-admin-token': adminToken },
      cache: 'no-store',
    })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (!res.ok) {
          setError(
            res.status === 401
              ? 'Unauthorized (401): wrong or missing Admin token.'
              : (data.error ?? `Failed to load approvals (${res.status}).`),
          );
          setItems([]);
          return;
        }
        setError(null);
        setItems(Array.isArray(data.approvals) ? data.approvals : []);
      })
      .catch(() => {
        if (!cancelled) {
          setError('Network error while loading approvals.');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [activeTab, adminToken]);

  function handleTabChange(tab: ApprovalTab) {
    setActiveTab(tab);
    setNotice(null);
  }

  async function handleReview(
    id: string,
    decision: 'approved' | 'rejected',
  ) {
    setError(null);
    setNotice(null);

    const reviewer = (reviewers[id] ?? '').trim();
    if (!reviewer) {
      setError('Please enter a reviewer name before submitting a decision.');
      return;
    }

    const noteValue = (notes[id] ?? '').trim();
    setActingId(id);

    try {
      const res = await fetch(`/api/approvals/${id}`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(adminToken ? { 'x-admin-token': adminToken } : {}),
        },
        body: JSON.stringify({
          decision,
          reviewedBy: reviewer,
          ...(noteValue ? { note: noteValue } : {}),
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 401) {
          setError('Unauthorized (401): wrong or missing Admin token.');
        } else if (res.status === 409) {
          setError(
            'Already reviewed (409): another admin already resolved this request. Refreshing...',
          );
          await loadApprovals(activeTab, adminToken);
        } else {
          setError(data.error ?? `Review failed with HTTP ${res.status}.`);
        }
        return;
      }

      setNotice(
        `Request ${decision === 'approved' ? 'approved' : 'rejected'} by ${reviewer}.`,
      );
      await loadApprovals(activeTab, adminToken);
    } catch {
      setError('Network error while submitting review.');
    } finally {
      setActingId(null);
    }
  }

  return (
    <div className="space-y-5">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void loadApprovals(activeTab, adminToken);
        }}
        className="flex flex-col gap-3 rounded-xl border border-zinc-200 bg-white p-4 shadow-xs sm:flex-row sm:items-end"
      >
        <div className="flex-1">
          <label
            htmlFor="approvals-admin-token"
            className="block text-xs font-medium uppercase tracking-wide text-zinc-600"
          >
            Admin token (stored in sessionStorage only)
          </label>
          <input
            id="approvals-admin-token"
            type="password"
            value={adminToken}
            onChange={(e) => setStoredAdminToken(e.target.value)}
            placeholder="Enter ADMIN_TOKEN to load and review approvals"
            className="mt-1.5 w-full max-w-md rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm text-zinc-900"
          />
        </div>
        <button
          type="submit"
          className="rounded-md bg-zinc-900 px-4 py-1.5 text-sm font-medium text-white hover:bg-zinc-800"
        >
          Load approvals
        </button>
      </form>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg border border-zinc-200 bg-white p-1">
          {(['pending', 'approved', 'rejected'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => handleTabChange(tab)}
              className={`rounded-md px-3.5 py-1.5 text-sm font-medium capitalize transition-colors ${
                activeTab === tab
                  ? 'bg-zinc-900 text-white'
                  : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        {adminToken.trim() !== '' && (
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadApprovals(activeTab, adminToken)}
            className="rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
          >
            {loading ? 'Loading...' : 'Refresh'}
          </button>
        )}
      </div>

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
          {error}
        </div>
      )}

      {notice && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-700">
          {notice}
        </div>
      )}

      {adminToken.trim() === '' ? (
        <div className="rounded-lg border border-zinc-200 bg-white p-6 text-center text-sm text-zinc-500">
          Enter your Admin token above and click &ldquo;Load approvals&rdquo; to
          view the inbox.
        </div>
      ) : loading && items.length === 0 ? (
        <div className="rounded-lg border border-zinc-200 bg-white p-6 text-center text-sm text-zinc-500">
          Loading {activeTab} approvals...
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-lg border border-zinc-200 bg-white p-6 text-center text-sm text-zinc-500">
          No {activeTab} approvals found.
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((item) => (
            <div
              key={item.id}
              className="rounded-xl border border-zinc-200 bg-white p-4 space-y-3 shadow-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-zinc-900">
                    {item.agentName}
                  </span>
                  <span className="font-mono text-xs font-medium text-zinc-800">
                    {item.tool}.{item.action}
                  </span>
                  <StatusBadge status={item.status} />
                </div>
                <span className="text-xs text-zinc-500">
                  {formatUtcDateTime(item.createdAt)}
                </span>
              </div>

              <div className="overflow-x-auto rounded bg-zinc-50 px-3 py-1.5 font-mono text-xs text-zinc-700">
                params: {formatCompactParams(item.params)}
              </div>

              <p className="text-sm text-zinc-700">{item.explanation}</p>

              {item.status === 'pending' ? (
                <div className="flex flex-col gap-2 border-t border-zinc-100 pt-3 sm:flex-row sm:items-center">
                  <input
                    type="text"
                    value={reviewers[item.id] ?? ''}
                    onChange={(e) =>
                      setReviewers((prev) => ({
                        ...prev,
                        [item.id]: e.target.value,
                      }))
                    }
                    placeholder="Reviewer name (e.g. demo-admin)"
                    className="rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm text-zinc-900 sm:w-52"
                  />
                  <input
                    type="text"
                    value={notes[item.id] ?? ''}
                    onChange={(e) =>
                      setNotes((prev) => ({
                        ...prev,
                        [item.id]: e.target.value,
                      }))
                    }
                    placeholder="Optional note"
                    className="flex-1 rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm text-zinc-900"
                  />
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={actingId === item.id}
                      onClick={() => void handleReview(item.id, 'approved')}
                      className="rounded-md bg-emerald-600 px-3.5 py-1.5 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      disabled={actingId === item.id}
                      onClick={() => void handleReview(item.id, 'rejected')}
                      className="rounded-md bg-red-600 px-3.5 py-1.5 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
                    >
                      Reject
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-2 border-t border-zinc-100 pt-2 text-xs text-zinc-600">
                  <span>
                    Reviewed by{' '}
                    <strong className="font-medium text-zinc-900">
                      {item.reviewedBy ?? 'unknown'}
                    </strong>
                  </span>
                  {item.reviewedAt && (
                    <span>at {formatUtcDateTime(item.reviewedAt)}</span>
                  )}
                  {item.note && (
                    <span className="text-zinc-700">
                      — &ldquo;{item.note}&rdquo;
                    </span>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
