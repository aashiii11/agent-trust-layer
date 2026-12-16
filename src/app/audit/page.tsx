import { and, asc, desc, eq, ilike } from 'drizzle-orm';
import Link from 'next/link';
import { ApprovalOutcomeBadge, DecisionBadge } from '../../components/Badges';
import { db } from '../../db';
import { actionAttempts, agents, approvals, policies } from '../../db/schema';
import {
  formatCompactParams,
  formatFinalOutcome,
  formatUtcDateTime,
} from '../../lib/format';

export const dynamic = 'force-dynamic';

type AuditSearchParams = Promise<{
  decision?: string | string[];
  agent?: string | string[];
  reason?: string | string[];
  approval?: string | string[];
}>;

function firstParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) {
    return value[0]?.trim() ?? '';
  }
  return value?.trim() ?? '';
}

export default async function AuditPage({
  searchParams,
}: {
  searchParams: AuditSearchParams;
}) {
  const sp = await searchParams;
  const decisionParam = firstParam(sp.decision);
  const agentParam = firstParam(sp.agent);
  const reasonParam = firstParam(sp.reason);
  const approvalParam = firstParam(sp.approval);

  const conditions = [];
  if (
    decisionParam === 'ALLOW' ||
    decisionParam === 'HOLD' ||
    decisionParam === 'DENY'
  ) {
    conditions.push(eq(actionAttempts.decision, decisionParam));
  }
  if (agentParam !== '') {
    conditions.push(eq(agents.name, agentParam));
  }
  if (reasonParam !== '') {
    conditions.push(ilike(actionAttempts.reasonCode, `%${reasonParam}%`));
  }
  if (
    approvalParam === 'pending' ||
    approvalParam === 'approved' ||
    approvalParam === 'rejected'
  ) {
    conditions.push(eq(approvals.status, approvalParam));
  }

  const [agentList, rows] = await Promise.all([
    db.select({ name: agents.name }).from(agents).orderBy(asc(agents.name)),
    db
      .select({
        id: actionAttempts.id,
        sessionId: actionAttempts.sessionId,
        agentId: actionAttempts.agentId,
        agentName: agents.name,
        tool: actionAttempts.tool,
        action: actionAttempts.action,
        params: actionAttempts.params,
        decision: actionAttempts.decision,
        reasonCode: actionAttempts.reasonCode,
        explanation: actionAttempts.explanation,
        matchedPolicyText: policies.sourceText,
        approvalStatus: approvals.status,
        reviewedBy: approvals.reviewedBy,
        createdAt: actionAttempts.createdAt,
      })
      .from(actionAttempts)
      .innerJoin(agents, eq(actionAttempts.agentId, agents.id))
      .leftJoin(policies, eq(actionAttempts.matchedPolicyId, policies.id))
      .leftJoin(approvals, eq(approvals.attemptId, actionAttempts.id))
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(actionAttempts.createdAt)),
  ]);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-900">
          Audit log
        </h1>
        <p className="mt-1 text-sm text-zinc-600">
          Append-only record of every evaluated agent tool-action request, newest
          first.
        </p>
      </div>

      <form
        method="GET"
        action="/audit"
        className="flex flex-wrap items-end gap-3 rounded-xl border border-zinc-200 bg-white p-4 shadow-xs"
      >
        <div className="flex flex-col gap-1">
          <label
            htmlFor="decision"
            className="text-xs font-medium text-zinc-600"
          >
            Decision
          </label>
          <select
            id="decision"
            name="decision"
            defaultValue={decisionParam}
            className="rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm text-zinc-900"
          >
            <option value="">All</option>
            <option value="ALLOW">ALLOW</option>
            <option value="HOLD">HOLD</option>
            <option value="DENY">DENY</option>
          </select>
        </div>

        <div className="flex flex-col gap-1">
          <label
            htmlFor="approval"
            className="text-xs font-medium text-zinc-600"
          >
            Approval
          </label>
          <select
            id="approval"
            name="approval"
            defaultValue={approvalParam}
            className="rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm text-zinc-900"
          >
            <option value="">All</option>
            <option value="pending">pending</option>
            <option value="approved">approved</option>
            <option value="rejected">rejected</option>
          </select>
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="agent" className="text-xs font-medium text-zinc-600">
            Agent
          </label>
          <select
            id="agent"
            name="agent"
            defaultValue={agentParam}
            className="rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm text-zinc-900"
          >
            <option value="">All</option>
            {agentList.map((a) => (
              <option key={a.name} value={a.name}>
                {a.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="reason" className="text-xs font-medium text-zinc-600">
            Reason code
          </label>
          <input
            id="reason"
            name="reason"
            type="text"
            defaultValue={reasonParam}
            placeholder="e.g. POLICY_DENY"
            className="rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm text-zinc-900"
          />
        </div>

        <div className="flex items-center gap-2">
          <button
            type="submit"
            className="rounded-md bg-zinc-900 px-3.5 py-1.5 text-sm font-medium text-white hover:bg-zinc-800"
          >
            Filter
          </button>
          <Link
            href="/audit"
            className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm font-medium text-zinc-700 hover:bg-zinc-50"
          >
            Reset
          </Link>
        </div>
      </form>

      <div className="rounded-xl border border-zinc-200 bg-white shadow-xs">
        <div className="border-b border-zinc-200 px-4 py-2.5 text-xs font-medium text-zinc-600">
          Showing {rows.length} attempt{rows.length === 1 ? '' : 's'}
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-zinc-200 text-sm">
            <thead className="bg-zinc-50 text-left text-xs font-medium uppercase tracking-wider text-zinc-600">
              <tr>
                <th className="px-4 py-2.5 whitespace-nowrap">Time</th>
                <th className="px-4 py-2.5 whitespace-nowrap">Agent</th>
                <th className="px-4 py-2.5 whitespace-nowrap">Tool.Action</th>
                <th className="px-4 py-2.5 whitespace-nowrap">Params</th>
                <th className="px-4 py-2.5 whitespace-nowrap">Decision</th>
                <th className="px-4 py-2.5 whitespace-nowrap">Approval</th>
                <th className="px-4 py-2.5 whitespace-nowrap">Final outcome</th>
                <th className="px-4 py-2.5 whitespace-nowrap">Reason code</th>
                <th className="px-4 py-2.5">Explanation</th>
                <th className="px-4 py-2.5">Matched policy</th>
                <th className="px-4 py-2.5 whitespace-nowrap">Session</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 bg-white">
              {rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={11}
                    className="px-4 py-6 text-center text-zinc-500"
                  >
                    No matching audit attempts found.
                  </td>
                </tr>
              ) : (
                rows.map((row) => (
                  <tr
                    key={row.id}
                    className="transition-colors hover:bg-zinc-50"
                  >
                    <td className="px-4 py-2.5 whitespace-nowrap text-xs text-zinc-500">
                      {formatUtcDateTime(row.createdAt)}
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap font-medium">
                      <Link
                        href={`/agents/${row.agentId}`}
                        className="text-zinc-900 hover:underline"
                      >
                        {row.agentName}
                      </Link>
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap font-mono text-xs text-zinc-800">
                      {row.tool}.{row.action}
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap font-mono text-xs text-zinc-600">
                      {formatCompactParams(row.params)}
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      <DecisionBadge decision={row.decision} />
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      <ApprovalOutcomeBadge
                        status={row.approvalStatus}
                        reviewedBy={row.reviewedBy}
                      />
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap text-xs font-medium text-zinc-800">
                      {formatFinalOutcome(
                        row.decision,
                        row.approvalStatus,
                        row.reviewedBy,
                      )}
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap font-mono text-xs text-zinc-700">
                      {row.reasonCode}
                    </td>
                    <td className="min-w-[260px] px-4 py-2.5 text-zinc-700">
                      {row.explanation}
                    </td>
                    <td className="min-w-[200px] px-4 py-2.5 text-xs text-zinc-600">
                      {row.matchedPolicyText ? (
                        <span className="rounded bg-zinc-100 px-2 py-0.5 font-medium text-zinc-800">
                          {row.matchedPolicyText}
                        </span>
                      ) : (
                        '-'
                      )}
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap text-xs">
                      <Link
                        href={`/sessions/${row.sessionId}`}
                        className="font-medium text-zinc-700 hover:text-zinc-900 hover:underline"
                      >
                        Session
                      </Link>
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
