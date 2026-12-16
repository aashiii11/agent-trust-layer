import { count, desc, eq } from 'drizzle-orm';
import Link from 'next/link';
import { DecisionBadge } from '../../components/Badges';
import { db } from '../../db';
import { actionAttempts, agents, approvals } from '../../db/schema';
import {
  formatCompactParams,
  formatFinalOutcome,
  formatUtcDateTime,
} from '../../lib/format';

export const dynamic = 'force-dynamic';

export default async function DashboardPage() {
  const [decisionRows, [pendingRow], recentAttempts] = await Promise.all([
    db
      .select({
        decision: actionAttempts.decision,
        total: count(),
      })
      .from(actionAttempts)
      .groupBy(actionAttempts.decision),
    db
      .select({ total: count() })
      .from(approvals)
      .where(eq(approvals.status, 'pending')),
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
        approvalStatus: approvals.status,
        reviewedBy: approvals.reviewedBy,
        createdAt: actionAttempts.createdAt,
      })
      .from(actionAttempts)
      .innerJoin(agents, eq(actionAttempts.agentId, agents.id))
      .leftJoin(approvals, eq(approvals.attemptId, actionAttempts.id))
      .orderBy(desc(actionAttempts.createdAt))
      .limit(8),
  ]);

  const countsByDecision = new Map(
    decisionRows.map((row) => [row.decision, Number(row.total)]),
  );
  const allowedCount = countsByDecision.get('ALLOW') ?? 0;
  const heldCount = countsByDecision.get('HOLD') ?? 0;
  const deniedCount = countsByDecision.get('DENY') ?? 0;
  const totalAttempts = allowedCount + heldCount + deniedCount;
  const pendingApprovals = Number(pendingRow?.total ?? 0);

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-zinc-200 bg-white p-5 shadow-xs">
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-900">
          Dashboard
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-zinc-700">
          Every AI agent tool call goes through a deny-by-default gate at{' '}
          <code className="rounded bg-zinc-100 px-1.5 py-0.5 text-xs text-zinc-800">
            POST /api/attempts
          </code>{' '}
          before anything executes. The server authenticates the agent&apos;s
          Bearer key by SHA-256 hash, verifies the agent is active and
          unexpired, checks explicit deny policies, enforces scoped permissions
          and numeric limits, and holds destructive or policy-gated actions for
          human approval—recording every outcome with a specific reason code and
          plain-English explanation in an append-only audit log.
        </p>
      </section>

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <div className="rounded-xl border border-zinc-200 bg-white p-4 shadow-xs">
          <div className="text-xs font-medium uppercase tracking-wide text-zinc-600">
            Total attempts
          </div>
          <div className="mt-2 text-2xl font-semibold text-zinc-900">
            {totalAttempts}
          </div>
        </div>
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 shadow-xs">
          <div className="text-xs font-medium uppercase tracking-wide text-emerald-700">
            Allowed
          </div>
          <div className="mt-2 text-2xl font-semibold text-emerald-800">
            {allowedCount}
          </div>
        </div>
        <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-4 shadow-xs">
          <div className="text-xs font-medium uppercase tracking-wide text-amber-800">
            Held
          </div>
          <div className="mt-2 text-2xl font-semibold text-amber-900">
            {heldCount}
          </div>
        </div>
        <div className="rounded-xl border border-red-200 bg-red-50/50 p-4 shadow-xs">
          <div className="text-xs font-medium uppercase tracking-wide text-red-700">
            Denied
          </div>
          <div className="mt-2 text-2xl font-semibold text-red-800">
            {deniedCount}
          </div>
        </div>
        <Link
          href="/approvals"
          className="col-span-2 rounded-xl border border-amber-200 bg-white p-4 shadow-xs transition-colors hover:bg-amber-50/40 sm:col-span-1"
        >
          <div className="text-xs font-medium uppercase tracking-wide text-amber-800">
            Pending approvals
          </div>
          <div className="mt-2 text-2xl font-semibold text-amber-900">
            {pendingApprovals}
          </div>
        </Link>
      </section>

      <section className="rounded-xl border border-zinc-200 bg-white shadow-xs">
        <div className="flex items-center justify-between border-b border-zinc-200 px-4 py-3">
          <h2 className="text-base font-semibold text-zinc-900">
            Recent attempts
          </h2>
          <Link
            href="/audit"
            className="text-sm font-medium text-zinc-700 transition-colors hover:text-zinc-900 hover:underline"
          >
            View full audit log
          </Link>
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
                <th className="px-4 py-2.5 whitespace-nowrap">Final outcome</th>
                <th className="px-4 py-2.5 whitespace-nowrap">Reason</th>
                <th className="px-4 py-2.5">Explanation</th>
                <th className="px-4 py-2.5 whitespace-nowrap">Session</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 bg-white">
              {recentAttempts.length === 0 ? (
                <tr>
                  <td
                    colSpan={9}
                    className="px-4 py-6 text-center text-zinc-500"
                  >
                    No action attempts recorded yet.
                  </td>
                </tr>
              ) : (
                recentAttempts.map((row) => (
                  <tr
                    key={row.id}
                    className="transition-colors hover:bg-zinc-50"
                  >
                    <td className="px-4 py-2.5 whitespace-nowrap text-xs text-zinc-600">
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
                    <td className="px-4 py-2.5 whitespace-nowrap text-xs">
                      <Link
                        href={`/sessions/${row.sessionId}`}
                        className="font-medium text-zinc-700 hover:text-zinc-900 hover:underline"
                      >
                        Replay
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
