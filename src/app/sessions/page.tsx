import { count, desc, eq } from 'drizzle-orm';
import Link from 'next/link';
import { db } from '../../db';
import { actionAttempts, agents, sessions } from '../../db/schema';
import { formatUtcDateTime } from '../../lib/format';

export const dynamic = 'force-dynamic';

export default async function SessionsPage() {
  const [sessionRows, decisionCounts] = await Promise.all([
    db
      .select({
        id: sessions.id,
        label: sessions.label,
        startedAt: sessions.startedAt,
        agentId: agents.id,
        agentName: agents.name,
      })
      .from(sessions)
      .innerJoin(agents, eq(sessions.agentId, agents.id))
      .orderBy(desc(sessions.startedAt)),
    db
      .select({
        sessionId: actionAttempts.sessionId,
        decision: actionAttempts.decision,
        total: count(),
      })
      .from(actionAttempts)
      .groupBy(actionAttempts.sessionId, actionAttempts.decision),
  ]);

  const countsBySession = new Map<
    string,
    { allow: number; hold: number; deny: number }
  >();

  for (const row of decisionCounts) {
    const entry = countsBySession.get(row.sessionId) ?? {
      allow: 0,
      hold: 0,
      deny: 0,
    };
    const total = Number(row.total);
    if (row.decision === 'ALLOW') entry.allow += total;
    else if (row.decision === 'HOLD') entry.hold += total;
    else if (row.decision === 'DENY') entry.deny += total;
    countsBySession.set(row.sessionId, entry);
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-900">
          Sessions
        </h1>
        <p className="mt-1 text-sm text-zinc-600">
          Agent execution sessions. Click any session to inspect its full
          step-by-step replay timeline.
        </p>
      </div>

      <div className="rounded-xl border border-zinc-200 bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-zinc-200 text-sm">
            <thead className="bg-zinc-50 text-left text-xs font-medium uppercase tracking-wider text-zinc-600">
              <tr>
                <th className="px-4 py-2.5 whitespace-nowrap">Label</th>
                <th className="px-4 py-2.5 whitespace-nowrap">Agent</th>
                <th className="px-4 py-2.5 whitespace-nowrap text-right">
                  Attempts
                </th>
                <th className="px-4 py-2.5 whitespace-nowrap text-right text-emerald-700">
                  Allow
                </th>
                <th className="px-4 py-2.5 whitespace-nowrap text-right text-amber-800">
                  Hold
                </th>
                <th className="px-4 py-2.5 whitespace-nowrap text-right text-red-700">
                  Deny
                </th>
                <th className="px-4 py-2.5 whitespace-nowrap">Started</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 bg-white">
              {sessionRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-4 py-6 text-center text-zinc-500"
                  >
                    No sessions recorded yet.
                  </td>
                </tr>
              ) : (
                sessionRows.map((session) => {
                  const counts = countsBySession.get(session.id) ?? {
                    allow: 0,
                    hold: 0,
                    deny: 0,
                  };
                  const total = counts.allow + counts.hold + counts.deny;
                  return (
                    <tr key={session.id} className="hover:bg-zinc-50">
                      <td className="px-4 py-3 whitespace-nowrap font-medium">
                        <Link
                          href={`/sessions/${session.id}`}
                          className="text-zinc-900 hover:underline"
                        >
                          {session.label}
                        </Link>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <Link
                          href={`/agents/${session.agentId}`}
                          className="text-zinc-700 hover:text-zinc-900 hover:underline"
                        >
                          {session.agentName}
                        </Link>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-right font-mono text-zinc-900">
                        {total}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-right font-mono text-emerald-700">
                        {counts.allow}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-right font-mono text-amber-800">
                        {counts.hold}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-right font-mono text-red-700">
                        {counts.deny}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-xs text-zinc-500">
                        {formatUtcDateTime(session.startedAt)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
