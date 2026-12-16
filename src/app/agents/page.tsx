import { asc, count, eq } from 'drizzle-orm';
import Link from 'next/link';
import { StatusBadge } from '../../components/Badges';
import { db } from '../../db';
import { agents, permissions } from '../../db/schema';
import { formatUtcDateTime } from '../../lib/format';

export const dynamic = 'force-dynamic';

export default async function AgentsPage() {
  const rows = await db
    .select({
      id: agents.id,
      name: agents.name,
      owner: agents.owner,
      description: agents.description,
      status: agents.status,
      credentialExpiresAt: agents.credentialExpiresAt,
      permissionCount: count(permissions.id),
    })
    .from(agents)
    .leftJoin(permissions, eq(permissions.agentId, agents.id))
    .groupBy(
      agents.id,
      agents.name,
      agents.owner,
      agents.description,
      agents.status,
      agents.credentialExpiresAt,
    )
    .orderBy(asc(agents.name));

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-900">
          Agents
        </h1>
        <p className="mt-1 text-sm text-zinc-600">
          Registered AI agents, credential status, and scoped permissions. API
          keys and key hashes are never exposed in the UI.
        </p>
      </div>

      <div className="rounded-lg border border-zinc-200 bg-white">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-zinc-200 text-sm">
            <thead className="bg-zinc-50 text-left text-xs font-medium uppercase tracking-wider text-zinc-500">
              <tr>
                <th className="px-4 py-2.5 whitespace-nowrap">Name</th>
                <th className="px-4 py-2.5 whitespace-nowrap">Owner</th>
                <th className="px-4 py-2.5">Description</th>
                <th className="px-4 py-2.5 whitespace-nowrap">Status</th>
                <th className="px-4 py-2.5 whitespace-nowrap">
                  Credential expiry
                </th>
                <th className="px-4 py-2.5 whitespace-nowrap text-right">
                  Permissions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 bg-white">
              {rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-6 text-center text-zinc-500"
                  >
                    No agents found.
                  </td>
                </tr>
              ) : (
                rows.map((agent) => (
                  <tr key={agent.id} className="hover:bg-zinc-50">
                    <td className="px-4 py-3 whitespace-nowrap font-medium">
                      <Link
                        href={`/agents/${agent.id}`}
                        className="text-zinc-900 hover:underline"
                      >
                        {agent.name}
                      </Link>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-zinc-700">
                      {agent.owner}
                    </td>
                    <td className="min-w-[260px] px-4 py-3 text-zinc-600">
                      {agent.description}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <StatusBadge status={agent.status} />
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-xs text-zinc-600">
                      {agent.credentialExpiresAt
                        ? formatUtcDateTime(agent.credentialExpiresAt)
                        : 'none'}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-right font-mono text-zinc-800">
                      {Number(agent.permissionCount)}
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
