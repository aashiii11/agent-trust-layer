'use client';

import { useRouter } from 'next/navigation';
import { useState, useSyncExternalStore } from 'react';
import { POLICY_TEMPLATES } from '../engine/policy-templates';
import {
  getAdminTokenServerSnapshot,
  getAdminTokenSnapshot,
  setStoredAdminToken,
  subscribeAdminToken,
} from '../lib/admin-token-store';
import { formatReadableRule, formatUtcDateTime } from '../lib/format';
import { EffectBadge } from './Badges';

const EXAMPLE_POLICIES = [
  'Deny any agent payments.refund over 2000',
  'Block marketing-bot sms.send',
  'Require approval for any agent server.restart',
];

export interface PolicyListItem {
  id: string;
  sourceText: string;
  compiledRule: unknown;
  effect: 'allow' | 'deny' | 'require_approval' | string;
  enabled: boolean;
  createdAt: string;
}

export function PoliciesClient({
  initialPolicies,
}: {
  initialPolicies: PolicyListItem[];
}) {
  const router = useRouter();
  const adminToken = useSyncExternalStore(
    subscribeAdminToken,
    getAdminTokenSnapshot,
    getAdminTokenServerSnapshot,
  );
  const [text, setText] = useState('');
  const [previewRule, setPreviewRule] = useState<unknown | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [applyingTemplateId, setApplyingTemplateId] = useState<string | null>(
    null,
  );

  async function applyTemplate(templateId: string) {
    setError(null);
    setStatusMessage(null);
    setApplyingTemplateId(templateId);

    try {
      const res = await fetch(`/api/policy-templates/${templateId}/apply`, {
        method: 'POST',
        headers: {
          ...(adminToken ? { 'x-admin-token': adminToken } : {}),
        },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 401) {
          setError('Unauthorized (401): enter a valid Admin token above.');
        } else {
          setError(data.error ?? `Apply failed with HTTP ${res.status}.`);
        }
        return;
      }

      setStatusMessage(`Added ${data.added ?? 0}, skipped ${data.skipped ?? 0}`);
      router.refresh();
    } catch {
      setError('Network error while applying policy template.');
    } finally {
      setApplyingTemplateId(null);
    }
  }

  async function submitPolicy(dryRun: boolean) {
    setError(null);
    setStatusMessage(null);
    if (dryRun) {
      setPreviewRule(null);
    }

    setBusy(true);
    try {
      const res = await fetch('/api/policies', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(adminToken ? { 'x-admin-token': adminToken } : {}),
        },
        body: JSON.stringify({ text, dryRun }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 401) {
          setError('Unauthorized (401): enter a valid Admin token above.');
        } else {
          setError(data.error ?? `Request failed with HTTP ${res.status}.`);
        }
        return;
      }

      if (dryRun) {
        setPreviewRule(data.compiledRule);
        setStatusMessage('Policy compiled successfully (dry run, not saved).');
      } else if (data.policy) {
        setText('');
        setPreviewRule(null);
        setStatusMessage('Policy saved and enabled.');
        router.refresh();
      }
    } catch {
      setError('Network error while contacting /api/policies.');
    } finally {
      setBusy(false);
    }
  }

  async function togglePolicy(policy: PolicyListItem) {
    setError(null);
    setStatusMessage(null);
    setTogglingId(policy.id);

    try {
      const res = await fetch(`/api/policies/${policy.id}`, {
        method: 'PATCH',
        headers: {
          'content-type': 'application/json',
          ...(adminToken ? { 'x-admin-token': adminToken } : {}),
        },
        body: JSON.stringify({ enabled: !policy.enabled }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 401) {
          setError('Unauthorized (401): enter a valid Admin token above.');
        } else {
          setError(data.error ?? `Toggle failed with HTTP ${res.status}.`);
        }
        return;
      }

      if (data.policy) {
        setStatusMessage(
          `Policy ${data.policy.enabled ? 'enabled' : 'disabled'}.`,
        );
        router.refresh();
      }
    } catch {
      setError('Network error while toggling policy.');
    } finally {
      setTogglingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-zinc-200 bg-white p-4 shadow-xs">
        <label
          htmlFor="policy-admin-token"
          className="block text-xs font-medium uppercase tracking-wide text-zinc-600"
        >
          Admin token (stored in sessionStorage only)
        </label>
        <input
          id="policy-admin-token"
          type="password"
          value={adminToken}
          onChange={(e) => setStoredAdminToken(e.target.value)}
          placeholder="Enter ADMIN_TOKEN to apply templates, preview, create, or toggle policies"
          className="mt-1.5 w-full max-w-md rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm text-zinc-900"
        />
      </div>

      <section className="rounded-xl border border-zinc-200 bg-white p-5 space-y-4 shadow-xs">
        <div>
          <h2 className="text-base font-semibold text-zinc-900">
            Policy templates
          </h2>
          <p className="mt-1 text-xs text-zinc-600">
            Apply starter guardrail bundles in one click. Existing matching
            sentences are skipped automatically.
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          {POLICY_TEMPLATES.map((template) => (
            <div
              key={template.id}
              className="flex flex-col justify-between rounded-lg border border-zinc-200 bg-zinc-50/50 p-4 space-y-3"
            >
              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-zinc-900">
                  {template.name}
                </h3>
                <p className="text-xs text-zinc-600">{template.description}</p>
                <ul className="space-y-1 text-xs text-zinc-700">
                  {template.policies.map((sentence) => (
                    <li
                      key={sentence}
                      className="rounded border border-zinc-200 bg-white px-2 py-1 font-mono text-[11px]"
                    >
                      {sentence}
                    </li>
                  ))}
                </ul>
              </div>
              <button
                type="button"
                disabled={applyingTemplateId === template.id}
                onClick={() => void applyTemplate(template.id)}
                className="w-full rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-100 disabled:opacity-50"
              >
                {applyingTemplateId === template.id
                  ? 'Applying...'
                  : 'Apply template'}
              </button>
            </div>
          ))}
        </div>
      </section>

      <div className="rounded-xl border border-zinc-200 bg-white p-5 space-y-4 shadow-xs">
        <div>
          <h2 className="text-base font-semibold text-zinc-900">
            Create policy
          </h2>
          <p className="mt-1 text-xs text-zinc-600">
            Write a plain-language rule. Click Preview to verify the compiled
            rule before saving.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {EXAMPLE_POLICIES.map((example) => (
            <button
              key={example}
              type="button"
              onClick={() => {
                setText(example);
                setError(null);
                setPreviewRule(null);
              }}
              className="rounded-full border border-zinc-200 bg-zinc-50 px-3 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-100"
            >
              {example}
            </button>
          ))}
        </div>

        <div className="flex flex-col gap-3 sm:flex-row">
          <input
            type="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder='e.g. "Deny any agent payments.refund over 2000"'
            className="flex-1 rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900"
          />
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void submitPolicy(true)}
              className="rounded-md border border-zinc-300 bg-white px-4 py-2 text-sm font-medium text-zinc-800 hover:bg-zinc-50 disabled:opacity-50"
            >
              Preview
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void submitPolicy(false)}
              className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
            >
              Save policy
            </button>
          </div>
        </div>

        {error && (
          <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </div>
        )}

        {statusMessage && (
          <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
            {statusMessage}
          </div>
        )}

        {previewRule !== null && (
          <div className="rounded-md border border-zinc-200 bg-zinc-50 p-3 text-xs">
            <div className="font-medium text-zinc-800">
              Compiled preview: {formatReadableRule(previewRule)}
            </div>
            <pre className="mt-1.5 overflow-x-auto font-mono text-zinc-700">
              {JSON.stringify(previewRule, null, 2)}
            </pre>
          </div>
        )}
      </div>

      <div className="rounded-xl border border-zinc-200 bg-white shadow-xs">
        <div className="border-b border-zinc-200 px-4 py-3">
          <h2 className="text-base font-semibold text-zinc-900">
            Policies ({initialPolicies.length})
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-zinc-200 text-sm">
            <thead className="bg-zinc-50 text-left text-xs font-medium uppercase tracking-wider text-zinc-500">
              <tr>
                <th className="px-4 py-2.5">Source text</th>
                <th className="px-4 py-2.5">Compiled rule</th>
                <th className="px-4 py-2.5 whitespace-nowrap">Effect</th>
                <th className="px-4 py-2.5 whitespace-nowrap">Enabled</th>
                <th className="px-4 py-2.5 whitespace-nowrap">Created</th>
                <th className="px-4 py-2.5 whitespace-nowrap text-right">
                  Toggle
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 bg-white">
              {initialPolicies.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-6 text-center text-zinc-500"
                  >
                    No policies configured yet.
                  </td>
                </tr>
              ) : (
                initialPolicies.map((policy) => (
                  <tr key={policy.id} className="hover:bg-zinc-50">
                    <td className="min-w-[220px] px-4 py-3 font-medium text-zinc-900">
                      {policy.sourceText}
                    </td>
                    <td className="min-w-[240px] px-4 py-3 text-xs text-zinc-600">
                      {formatReadableRule(policy.compiledRule)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <EffectBadge effect={policy.effect} />
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {policy.enabled ? (
                        <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                          enabled
                        </span>
                      ) : (
                        <span className="inline-flex items-center rounded-full border border-zinc-200 bg-zinc-100 px-2.5 py-0.5 text-xs font-medium text-zinc-600">
                          disabled
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-xs text-zinc-500">
                      {formatUtcDateTime(policy.createdAt)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-right">
                      <button
                        type="button"
                        disabled={togglingId === policy.id}
                        onClick={() => void togglePolicy(policy)}
                        className="rounded-md border border-zinc-300 bg-white px-3 py-1 text-xs font-medium text-zinc-800 hover:bg-zinc-50 disabled:opacity-50"
                      >
                        {policy.enabled ? 'Disable' : 'Enable'}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
