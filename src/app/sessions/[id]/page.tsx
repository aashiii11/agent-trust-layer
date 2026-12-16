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
  formatElapsedDuration,
  formatTimeOffset,
  formatUtcDateTime,
} from '../../../lib/format';

export const dynamic = 'force-dynamic';

interface AttemptRow {
  id: string;
  tool: string;
  action: string;
  params: unknown;
  decision: 'ALLOW' | 'DENY' | 'HOLD';
  reasonCode: string;
  explanation: string;
  createdAt: Date;
  matchedPolicyText: string | null;
  approvalId: string | null;
  approvalStatus: 'pending' | 'approved' | 'rejected' | null;
  reviewedBy: string | null;
  reviewedAt: Date | null;
  reviewNote: string | null;
}

type TimelineItem =
  | {
      key: string;
      kind: 'attempt';
      sortTime: number;
      tieBreaker: number;
      timestamp: Date;
      attempt: AttemptRow;
    }
  | {
      key: string;
      kind: 'approval_pending';
      sortTime: number;
      tieBreaker: number;
      timestamp: Date;
      attempt: AttemptRow;
    }
  | {
      key: string;
      kind: 'approval_reviewed';
      sortTime: number;
      tieBreaker: number;
      timestamp: Date;
      attempt: AttemptRow;
      status: 'approved' | 'rejected';
      reviewedAt: Date;
    };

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

  const attempts = await db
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
      approvalId: approvals.id,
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
  let approvedCount = 0;
  let rejectedCount = 0;
  let pendingCount = 0;

  const timeline: TimelineItem[] = [];

  for (const attempt of attempts) {
    if (attempt.decision === 'ALLOW') allowCount += 1;
    else if (attempt.decision === 'HOLD') holdCount += 1;
    else if (attempt.decision === 'DENY') denyCount += 1;

    timeline.push({
      key: `attempt-${attempt.id}`,
      kind: 'attempt',
      sortTime: attempt.createdAt.getTime(),
      tieBreaker: 0,
      timestamp: attempt.createdAt,
      attempt,
    });

    if (attempt.approvalStatus === 'pending') {
      pendingCount += 1;
      timeline.push({
        key: `approval-${attempt.approvalId ?? attempt.id}`,
        kind: 'approval_pending',
        sortTime: attempt.createdAt.getTime(),
        tieBreaker: 1,
        timestamp: attempt.createdAt,
        attempt,
      });
    } else if (
      attempt.approvalStatus === 'approved' ||
      attempt.approvalStatus === 'rejected'
    ) {
      if (attempt.approvalStatus === 'approved') approvedCount += 1;
      else rejectedCount += 1;

      const reviewedAt = attempt.reviewedAt ?? attempt.createdAt;
      timeline.push({
        key: `approval-${attempt.approvalId ?? attempt.id}`,
        kind: 'approval_reviewed',
        sortTime: reviewedAt.getTime(),
        tieBreaker: 1,
        timestamp: reviewedAt,
        attempt,
        status: attempt.approvalStatus,
        reviewedAt,
      });
    }
  }

  timeline.sort(
    (a, b) => a.sortTime - b.sortTime || a.tieBreaker - b.tieBreaker,
  );

  const firstTimestamp = timeline[0]?.timestamp ?? session.startedAt;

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

          <div className="flex flex-col items-start gap-2 sm:items-end">
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium">
              <span className="rounded-full border border-zinc-200 bg-zinc-50 px-3 py-1 text-zinc-700">
                {attempts.length} attempts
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
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium">
              <span className="rounded-full border border-emerald-200 bg-emerald-50/70 px-2.5 py-0.5 text-emerald-700">
                {approvedCount} approved
              </span>
              <span className="rounded-full border border-red-200 bg-red-50/70 px-2.5 py-0.5 text-red-700">
                {rejectedCount} rejected
              </span>
              <span className="rounded-full border border-amber-200 bg-amber-50/70 px-2.5 py-0.5 text-amber-800">
                {pendingCount} pending
              </span>
            </div>
          </div>
        </div>
      </div>

      {timeline.length === 0 ? (
        <div className="rounded-xl border border-zinc-200 bg-white p-6 text-center text-sm text-zinc-500 shadow-xs">
          No attempts recorded in this session yet.
        </div>
      ) : (
        <ol className="relative space-y-4 border-l-2 border-zinc-200 pl-6">
          {timeline.map((event, index) => {
            const stepNumber = index + 1;

            if (event.kind === 'approval_pending') {
              return (
                <li
                  key={event.key}
                  className="relative rounded-xl border border-amber-200 bg-amber-50/50 p-4 shadow-xs"
                >
                  <span
                    aria-hidden="true"
                    className="absolute -left-[31px] top-5 h-3.5 w-3.5 animate-pulse rounded-full border-2 border-amber-200 bg-amber-500"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">
                        Step {stepNumber}
                      </span>
                      <span className="inline-flex h-2 w-2 animate-pulse rounded-full bg-amber-500" />
                      <span className="text-sm font-semibold text-amber-950">
                        Waiting for human review
                      </span>
                      <span className="font-mono text-xs text-amber-900">
                        ({event.attempt.tool}.{event.attempt.action})
                      </span>
                    </div>
                    <StatusBadge status="pending" />
                  </div>
                  <p className="mt-2 text-xs text-amber-900">
                    Held since {formatUtcDateTime(event.attempt.createdAt)}.
                    Review in{' '}
                    <Link
                      href="/approvals"
                      className="font-medium underline hover:text-amber-950"
                    >
                      Approvals
                    </Link>
                    .
                  </p>
                </li>
              );
            }

            if (event.kind === 'approval_reviewed') {
              const isApproved = event.status === 'approved';
              const cardStyles = isApproved
                ? 'border-emerald-200 bg-emerald-50/40'
                : 'border-red-200 bg-red-50/40';
              const dotStyles = isApproved
                ? 'border-emerald-200 bg-emerald-600'
                : 'border-red-200 bg-red-600';
              const heading = isApproved
                ? 'Human review: APPROVED'
                : 'Human review: REJECTED';
              const elapsedAfterHold = formatElapsedDuration(
                event.reviewedAt,
                event.attempt.createdAt,
              );

              return (
                <li
                  key={event.key}
                  className={`relative rounded-xl border p-4 shadow-xs ${cardStyles}`}
                >
                  <span
                    aria-hidden="true"
                    className={`absolute -left-[31px] top-5 h-3.5 w-3.5 rounded-full border-2 ${dotStyles}`}
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-white px-2 py-0.5 text-xs font-semibold text-zinc-700 border border-zinc-200">
                        Step {stepNumber}
                      </span>
                      <span className="font-mono text-xs text-zinc-600">
                        {formatTimeOffset(event.timestamp, firstTimestamp)}
                      </span>
                      <span className="text-sm font-semibold text-zinc-900">
                        {heading}
                      </span>
                      <span className="font-mono text-xs text-zinc-700">
                        ({event.attempt.tool}.{event.attempt.action})
                      </span>
                    </div>
                    <StatusBadge status={event.status} />
                  </div>

                  <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-700">
                    <span>
                      Reviewed by:{' '}
                      <strong className="font-semibold text-zinc-900">
                        {event.attempt.reviewedBy ?? 'unknown'}
                      </strong>
                    </span>
                    <span>
                      Reviewed at: {formatUtcDateTime(event.reviewedAt)}
                    </span>
                    <span className="font-mono text-zinc-800">
                      {elapsedAfterHold} after the hold
                    </span>
                  </div>

                  {event.attempt.reviewNote && (
                    <p className="mt-2 text-sm text-zinc-800">
                      Note: &ldquo;{event.attempt.reviewNote}&rdquo;
                    </p>
                  )}
                </li>
              );
            }

            const step = event.attempt;
            const dotColor =
              step.decision === 'ALLOW'
                ? 'bg-emerald-500 border-emerald-200'
                : step.decision === 'HOLD'
                  ? 'bg-amber-500 border-amber-200'
                  : 'bg-red-500 border-red-200';

            return (
              <li
                key={event.key}
                className="relative rounded-xl border border-zinc-200 bg-white p-4 shadow-xs"
              >
                <span
                  aria-hidden="true"
                  className={`absolute -left-[31px] top-5 h-3.5 w-3.5 rounded-full border-2 ${dotColor}`}
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-zinc-100 px-2 py-0.5 text-xs font-semibold text-zinc-700">
                      Step {stepNumber}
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

                <div className="mt-2 overflow-x-auto rounded bg-zinc-50 px-3 py-1.5 font-mono text-xs text-zinc-700">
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
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
