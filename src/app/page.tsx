import { count, desc, eq } from 'drizzle-orm';
import Link from 'next/link';
import { DecisionBadge } from '../components/Badges';
import { db } from '../db';
import { actionAttempts, agents, approvals, sessions } from '../db/schema';
import { formatUtcDateTime } from '../lib/format';

export const dynamic = 'force-dynamic';

const HOW_IT_WORKS_STEPS = [
  {
    step: '1',
    title: 'Agent asks',
    description:
      'Before running a tool, the agent sends tool, action, and params with its Bearer key.',
  },
  {
    step: '2',
    title: 'Policy engine decides',
    description:
      'Pure rules check agent status, key expiry, deny policies, permissions, and numeric caps.',
  },
  {
    step: '3',
    title: 'Human approves risky actions',
    description:
      'Destructive or policy-gated calls pause as HOLD until an admin approves or rejects.',
  },
  {
    step: '4',
    title: 'Everything is logged and replayable',
    description:
      'Every decision lands in an append-only audit log grouped into step-by-step session replays.',
  },
];

export default async function HomePage() {
  const [decisionRows, [pendingRow], [latestSession], latestDecisions] =
    await Promise.all([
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
        .select({ id: sessions.id })
        .from(sessions)
        .orderBy(desc(sessions.startedAt))
        .limit(1),
      db
        .select({
          id: actionAttempts.id,
          sessionId: actionAttempts.sessionId,
          agentId: actionAttempts.agentId,
          agentName: agents.name,
          tool: actionAttempts.tool,
          action: actionAttempts.action,
          decision: actionAttempts.decision,
          reasonCode: actionAttempts.reasonCode,
          explanation: actionAttempts.explanation,
          createdAt: actionAttempts.createdAt,
        })
        .from(actionAttempts)
        .innerJoin(agents, eq(actionAttempts.agentId, agents.id))
        .orderBy(desc(actionAttempts.createdAt))
        .limit(5),
    ]);

  const countsByDecision = new Map(
    decisionRows.map((row) => [row.decision, Number(row.total)]),
  );
  const allowedCount = countsByDecision.get('ALLOW') ?? 0;
  const heldCount = countsByDecision.get('HOLD') ?? 0;
  const deniedCount = countsByDecision.get('DENY') ?? 0;
  const totalAttempts = allowedCount + heldCount + deniedCount;
  const pendingApprovals = Number(pendingRow?.total ?? 0);

  const replayHref = latestSession
    ? `/sessions/${latestSession.id}`
    : '/sessions';

  const protections = [
    {
      title: 'Runaway refunds',
      metric: `${deniedCount} denied`,
      summary:
        'Enforces per-action max_amount limits and plain-language deny policies so a single bug cannot issue an oversized refund.',
    },
    {
      title: 'Unauthorized tools',
      metric: `${pendingApprovals} pending`,
      summary:
        'Checks active status, credential expiry, and scoped permissions before every call—missing grants fail closed by default.',
    },
    {
      title: 'Silent destructive actions',
      metric: `${heldCount} held`,
      summary:
        'Flags destructive actions like refunds and server restarts for explicit human sign-off before execution proceeds.',
    },
    {
      title: 'No audit trail',
      metric: `${totalAttempts} total attempts`,
      summary:
        'Captures an immutable record of every request, matched policy, reason code, and approval outcome for replay.',
    },
  ];

  return (
    <div className="space-y-10">
      <section className="rounded-xl border border-zinc-200 bg-white px-6 py-10 shadow-xs sm:px-10 sm:py-12">
        <div className="max-w-3xl space-y-5">
          <span className="inline-flex items-center rounded-full border border-zinc-200 bg-zinc-50 px-3 py-1 text-xs font-medium text-zinc-700">
            AI Agent Control Plane
          </span>
          <h1 className="text-3xl font-semibold tracking-tight text-zinc-900 sm:text-4xl">
            Agent Trust Layer
          </h1>
          <p className="text-base leading-relaxed text-zinc-700 sm:text-lg">
            Every AI agent action is checked before it happens - denied by
            default, explained every time
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Link
              href="/dashboard"
              className="inline-flex items-center justify-center rounded-lg bg-zinc-900 px-5 py-2.5 text-sm font-medium text-white shadow-xs transition-colors hover:bg-zinc-800"
            >
              View live dashboard
            </Link>
            <Link
              href={replayHref}
              className="inline-flex items-center justify-center rounded-lg border border-zinc-300 bg-white px-5 py-2.5 text-sm font-medium text-zinc-800 shadow-xs transition-colors hover:bg-zinc-50"
            >
              See a session replay
            </Link>
          </div>
        </div>
      </section>

      <section aria-labelledby="how-it-works-heading" className="space-y-4">
        <h2
          id="how-it-works-heading"
          className="text-lg font-semibold tracking-tight text-zinc-900"
        >
          How it works
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {HOW_IT_WORKS_STEPS.map((item) => (
            <div
              key={item.step}
              className="rounded-xl border border-zinc-200 bg-white p-5 shadow-xs"
            >
              <div className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-zinc-900 text-xs font-semibold text-white">
                {item.step}
              </div>
              <h3 className="mt-3 text-sm font-semibold text-zinc-900">
                {item.title}
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-zinc-600">
                {item.description}
              </p>
            </div>
          ))}
        </div>
      </section>

      <section aria-labelledby="protects-against-heading" className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2
            id="protects-against-heading"
            className="text-lg font-semibold tracking-tight text-zinc-900"
          >
            What it protects against
          </h2>
          <p className="text-xs font-medium text-zinc-600">
            Live stats: {totalAttempts} total attempts • {deniedCount} denied •{' '}
            {heldCount} held • {pendingApprovals} pending
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {protections.map((card) => (
            <div
              key={card.title}
              className="flex flex-col justify-between rounded-xl border border-zinc-200 bg-white p-5 shadow-xs"
            >
              <div>
                <div className="text-xs font-semibold uppercase tracking-wide text-zinc-500">
                  {card.metric}
                </div>
                <h3 className="mt-1.5 text-base font-semibold text-zinc-900">
                  {card.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-zinc-600">
                  {card.summary}
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section
        aria-labelledby="latest-decisions-heading"
        className="rounded-xl border border-zinc-200 bg-white shadow-xs"
      >
        <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-3.5">
          <h2
            id="latest-decisions-heading"
            className="text-base font-semibold text-zinc-900"
          >
            Latest decisions
          </h2>
          <Link
            href="/audit"
            className="text-sm font-medium text-zinc-700 transition-colors hover:text-zinc-900 hover:underline"
          >
            All audit logs &rarr;
          </Link>
        </div>
        {latestDecisions.length === 0 ? (
          <div className="px-5 py-6 text-center text-sm text-zinc-500">
            No decisions recorded yet.
          </div>
        ) : (
          <ul className="divide-y divide-zinc-100">
            {latestDecisions.map((item) => (
              <li
                key={item.id}
                className="flex flex-col gap-2 px-5 py-4 transition-colors hover:bg-zinc-50 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <DecisionBadge decision={item.decision} />
                    <Link
                      href={`/agents/${item.agentId}`}
                      className="text-sm font-semibold text-zinc-900 hover:underline"
                    >
                      {item.agentName}
                    </Link>
                    <span className="font-mono text-xs text-zinc-700">
                      {item.tool}.{item.action}
                    </span>
                    <span className="font-mono text-xs text-zinc-500">
                      {item.reasonCode}
                    </span>
                  </div>
                  <p className="text-sm text-zinc-700">{item.explanation}</p>
                </div>
                <div className="flex shrink-0 items-center gap-3 text-xs text-zinc-500">
                  <span>{formatUtcDateTime(item.createdAt)}</span>
                  <Link
                    href={`/sessions/${item.sessionId}`}
                    className="font-medium text-zinc-700 hover:text-zinc-900 hover:underline"
                  >
                    Replay
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <footer className="flex flex-col items-start justify-between gap-2 border-t border-zinc-200 pt-6 text-xs text-zinc-600 sm:flex-row sm:items-center">
        <span>Demo data - all agents, tools and actions are fictional.</span>
        <a
          href="https://github.com/your-org/agent-trust-layer"
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium text-zinc-700 transition-colors hover:text-zinc-900 hover:underline"
        >
          GitHub repository
        </a>
      </footer>
    </div>
  );
}
