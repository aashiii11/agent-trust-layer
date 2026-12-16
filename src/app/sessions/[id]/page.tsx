import { asc, eq } from 'drizzle-orm';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { DecisionBadge, StatusBadge } from '../../../components/Badges';
import { db } from '../../../db';
import {
  actionAttempts,
  agents,
  approvals,
  policies,
  sessions,
} from '../../../db/schema';
import { isValidUuid } from '../../../lib/api-utils';
import {
  formatCompactParams,
  formatTimeOffset,
  formatUtcDateTime,
} from '../../../lib/format';

export const dynamic = 'force-dynamic';

export default async function SessionReplayPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!isValidUuid(id)) {
    notFound();
  }

  const [session] = await db
    .select({
      id: sessions.id,
      label: sessions.label,
      startedAt: sessions.startedAt,
      agentId: agents.id,
      agentName: agents.name,
      agentStatus: agents.status,
    })
    .from(sessions)
    .innerJoin(agents, eq(sessions.agentId, agents.id))
    .where(eq(sessions.id, id))
    .limit(1);

  if (!session) {
    notFound();
  }

  const steps = await db
    .select({
      id: actionAttempts.id,
      tool: actionAttempts.tool,
      action: actionAttempts.action,
      params: actionAttempts.params,
      decision: actionAttempts.decision,
      reasonCode: actionAttempts.reasonCode,
      explanation: actionAttempts.explanation,
      createdAt: actionAttempts.createdAt,
      matchedPolicyText: policies.sourceText,
      approvalStatus: approvals.status,
      reviewedBy: approvals.reviewedBy,
      reviewedAt: approvals.reviewedAt,
      reviewNote: approvals.note,
    })
    .from(actionAttempts)
    .leftJoin(policies, eq(actionAttempts.matchedPolicyId, policies.id))
    .leftJoin(approvals, eq(approvals.attemptId, actionAttempts.id))
    .where(eq(actionAttempts.sessionId, session.id))
    .orderBy(asc(actionAttempts.createdAt), asc(actionAttempts.id));

  let allowCount = 0;
  let holdCount = 0;
  let denyCount = 0;
  for (const step of steps) {
    if (step.decision === 'ALLOW') allowCount += 1;
    else if (step.decision === 'HOLD') holdCount += 1;
    else if (step.decision === 'DENY') denyCount += 1;
  }

  const firstTimestamp = steps[0]?.createdAt ?? session.startedAt;

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-zinc-200 bg-white p-5 shadow-xs">
        <Link
          href="/sessions"
          className="text-xs font-medium text-zinc-500 hover:text-zinc-800 hover:underline"
        >
          &larr; Back to Sessions
        </Link>
        <div className="mt-2 flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-zinc-900">
              Session Replay: {session.label}
            </h1>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-zinc-600">
              <span>Agent:</span>
              <Link
                href={`/agents/${session.agentId}`}
                className="font-medium text-zinc-900 hover:underline"
              >
                {session.agentName}
              </Link>
              <StatusBadge status={session.agentStatus} />
              <span className="text-zinc-400">•</span>
              <span className="text-xs text-zinc-500">
                Started {formatUtcDateTime(session.startedAt)}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs font-medium">
            <span className="rounded-full border border-zinc-200 bg-zinc-50 px-3 py-1 text-zinc-700">
              {steps.length} total
            </span>
            <span className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-emerald-700">
              {allowCount} ALLOW
            </span>
            <span className="rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-amber-800">
              {holdCount} HOLD
            </span>
            <span className="rounded-full border border-red-200 bg-red-50 px-3 py-1 text-red-700">
              {denyCount} DENY
            </span>
          </div>
        </div>
      </div>

      {steps.length === 0 ? (
        <div className="rounded-lg border border-zinc-200 bg-white p-6 text-center text-sm text-zinc-500">
          No attempts recorded in this session yet.
        </div>
      ) : (
        <ol className="relative space-y-4 border-l-2 border-zinc-200 pl-6">
          {steps.map((step, index) => {
            const dotColor =
              step.decision === 'ALLOW'
                ? 'bg-emerald-500 border-emerald-200'
                : step.decision === 'HOLD'
                  ? 'bg-amber-500 border-amber-200'
                  : 'bg-red-500 border-red-200';

            return (
              <li
                key={step.id}
                className="relative rounded-xl border border-zinc-200 bg-white p-4 shadow-xs"
              >
                <span
                  aria-hidden="true"
                  className={`absolute -left-[31px] top-5 h-3.5 w-3.5 rounded-full border-2 ${dotColor}`}
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-zinc-100 px-2 py-0.5 text-xs font-semibold text-zinc-700">
                      Step {index + 1}
                    </span>
                    <span className="font-mono text-xs text-zinc-500">
                      {formatTimeOffset(step.createdAt, firstTimestamp)}
                    </span>
                    <span className="font-mono text-sm font-semibold text-zinc-900">
                      {step.tool}.{step.action}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <DecisionBadge decision={step.decision} />
                    <span className="font-mono text-xs text-zinc-600">
                      {step.reasonCode}
                    </span>
                  </div>
                </div>

                <div className="mt-2 rounded bg-zinc-50 px-3 py-1.5 font-mono text-xs text-zinc-700 overflow-x-auto">
                  params: {formatCompactParams(step.params)}
                </div>

                <p className="mt-2 text-sm text-zinc-700">{step.explanation}</p>

                {step.matchedPolicyText && (
                  <div className="mt-2 text-xs text-zinc-600">
                    <span className="font-medium text-zinc-800">
                      Matched policy:
                    </span>{' '}
                    <span className="rounded bg-zinc-100 px-2 py-0.5 font-medium text-zinc-800">
                      {step.matchedPolicyText}
                    </span>
                  </div>
                )}

                {step.approvalStatus && (
                  <div className="mt-3 flex flex-wrap items-center gap-2 rounded-md border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-700">
                    <span className="font-medium text-zinc-800">Approval:</span>
                    <StatusBadge status={step.approvalStatus} />
                    {step.reviewedBy && (
                      <span>
                        by{' '}
                        <strong className="font-medium text-zinc-900">
                          {step.reviewedBy}
                        </strong>
                      </span>
                    )}
                    {step.reviewedAt && (
                      <span className="text-zinc-500">
                        at {formatUtcDateTime(step.reviewedAt)}
                      </span>
                    )}
                    {step.reviewNote && (
                      <span className="text-zinc-700">
                        — &ldquo;{step.reviewNote}&rdquo;
                      </span>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
