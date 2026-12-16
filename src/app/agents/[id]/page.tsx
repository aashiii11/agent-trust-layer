import { and, asc, desc, eq } from 'drizzle-orm';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { DecisionBadge, StatusBadge } from '../../../components/Badges';
import { db } from '../../../db';
import {
  actionAttempts,
  agents,
  permissions,
  policies,
  toolActions,
  tools,
} from '../../../db/schema';
import { isValidUuid } from '../../../lib/api-utils';
import { formatCompactParams, formatUtcDateTime } from '../../../lib/format';

export const dynamic = 'force-dynamic';

export default async function AgentDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!isValidUuid(id)) {
    notFound();
  }

  const [agent] = await db
    .select({
      id: agents.id,
      name: agents.name,
      owner: agents.owner,
      description: agents.description,
      status: agents.status,
      credentialExpiresAt: agents.credentialExpiresAt,
      createdAt: agents.createdAt,
    })
    .from(agents)
    .where(eq(agents.id, id))
    .limit(1);

  if (!agent) {
    notFound();
  }

  const [scopedPermissions, recentAttempts] = await Promise.all([
    db
      .select({
        id: permissions.id,
        toolName: tools.name,
        action: permissions.action,
        limitType: permissions.limitType,
        limitValue: permissions.limitValue,
        isDestructive: toolActions.isDestructive,
      })
      .from(permissions)
      .innerJoin(tools, eq(permissions.toolId, tools.id))
      .leftJoin(
        toolActions,
        and(
          eq(toolActions.toolId, permissions.toolId),
          eq(toolActions.action, permissions.action),
        ),
      )
      .where(eq(permissions.agentId, agent.id))
      .orderBy(asc(tools.name), asc(permissions.action)),
    db
      .select({
        id: actionAttempts.id,
        sessionId: actionAttempts.sessionId,
        tool: actionAttempts.tool,
        action: actionAttempts.action,
        params: actionAttempts.params,
        decision: actionAttempts.decision,
        reasonCode: actionAttempts.reasonCode,
        explanation: actionAttempts.explanation,
        policyText: policies.sourceText,
        createdAt: actionAttempts.createdAt,
      })
      .from(actionAttempts)
      .leftJoin(policies, eq(actionAttempts.matchedPolicyId, policies.id))
      .where(eq(actionAttempts.agentId, agent.id))
      .orderBy(desc(actionAttempts.createdAt))
      .limit(20),
  ]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            href="/agents"
            className="text-xs font-medium text-zinc-500 hover:text-zinc-800 hover:underline"
          >
            &larr; Back to Agents
          </Link>
          <div className="mt-1 flex items-center gap-3">
            <h1 className="text-2xl font-semibold tracking-tight text-zinc-900">
              {agent.name}
            </h1>
            <StatusBadge status={agent.status} />
          </div>
          <p className="mt-1 text-sm text-zinc-600">{agent.description}</p>
        </div>
        <div className="rounded-lg border border-zinc-200 bg-white px-4 py-3 text-xs text-zinc-600">
          <div>
            <span className="font-medium text-zinc-800">Owner:</span>{' '}
            {agent.owner}
          </div>
          <div className="mt-1">
            <span className="font-medium text-zinc-800">
              Credential expiry:
            </span>{' '}
            {agent.credentialExpiresAt
              ? formatUtcDateTime(agent.credentialExpiresAt)
              : 'none'}
          </div>
        </div>
      </div>

      <section className="rounded-lg border border-zinc-200 bg-white">
        <div className="border-b border-zinc-200 px-4 py-3">
          <h2 className="text-base font-semibold text-zinc-900">
            Scoped permissions ({scopedPermissions.length})
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-zinc-200 text-sm">
            <thead className="bg-zinc-50 text-left text-xs font-medium uppercase tracking-wider text-zinc-500">
              <tr>
                <th className="px-4 py-2.5 whitespace-nowrap">Tool.Action</th>
                <th className="px-4 py-2.5 whitespace-nowrap">Limit type</th>
                <th className="px-4 py-2.5 whitespace-nowrap">Limit value</th>
                <th className="px-4 py-2.5 whitespace-nowrap">Destructive</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 bg-white">
              {scopedPermissions.length === 0 ? (
                <tr>
                  <td
                    colSpan={4}
                    className="px-4 py-6 text-center text-zinc-500"
                  >
                    This agent has no granted permissions.
                  </td>
                </tr>
              ) : (
                scopedPermissions.map((perm) => (
                  <tr key={perm.id} className="hover:bg-zinc-50">
                    <td className="px-4 py-2.5 whitespace-nowrap font-mono text-xs font-medium text-zinc-900">
                      {perm.toolName}.{perm.action}
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap font-mono text-xs text-zinc-700">
                      {perm.limitType}
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap font-mono text-xs text-zinc-700">
                      {perm.limitValue !== null ? perm.limitValue : '-'}
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      {perm.isDestructive ? (
                        <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800">
                          destructive
                        </span>
                      ) : (
                        <span className="inline-flex items-center rounded-full border border-zinc-200 bg-zinc-50 px-2.5 py-0.5 text-xs font-medium text-zinc-600">
                          standard
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-lg border border-zinc-200 bg-white">
        <div className="border-b border-zinc-200 px-4 py-3">
          <h2 className="text-base font-semibold text-zinc-900">
            Recent attempts (last {recentAttempts.length})
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-zinc-200 text-sm">
            <thead className="bg-zinc-50 text-left text-xs font-medium uppercase tracking-wider text-zinc-500">
              <tr>
                <th className="px-4 py-2.5 whitespace-nowrap">Time</th>
                <th className="px-4 py-2.5 whitespace-nowrap">Tool.Action</th>
                <th className="px-4 py-2.5 whitespace-nowrap">Params</th>
                <th className="px-4 py-2.5 whitespace-nowrap">Decision</th>
                <th className="px-4 py-2.5 whitespace-nowrap">Reason</th>
                <th className="px-4 py-2.5">Explanation</th>
                <th className="px-4 py-2.5 whitespace-nowrap">Session</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 bg-white">
              {recentAttempts.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-4 py-6 text-center text-zinc-500"
                  >
                    No attempts recorded for this agent yet.
                  </td>
                </tr>
              ) : (
                recentAttempts.map((row) => (
                  <tr key={row.id} className="hover:bg-zinc-50">
                    <td className="px-4 py-2.5 whitespace-nowrap text-xs text-zinc-500">
                      {formatUtcDateTime(row.createdAt)}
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
