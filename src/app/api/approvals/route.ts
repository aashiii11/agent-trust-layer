import { desc, eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { db } from '../../../db';
import { actionAttempts, agents, approvals } from '../../../db/schema';
import { requireAdminToken } from '../../../lib/api-utils';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const VALID_STATUSES = new Set(['pending', 'approved', 'rejected'] as const);
type ApprovalStatus = 'pending' | 'approved' | 'rejected';

export async function GET(request: Request) {
  const authError = requireAdminToken(request);
  if (authError) {
    return authError;
  }

  const url = new URL(request.url);
  const statusParam = url.searchParams.get('status') ?? 'pending';

  if (!VALID_STATUSES.has(statusParam as ApprovalStatus)) {
    return NextResponse.json(
      { error: 'status must be pending, approved, or rejected' },
      { status: 400 },
    );
  }

  const status = statusParam as ApprovalStatus;

  const rows = await db
    .select({
      id: approvals.id,
      attemptId: approvals.attemptId,
      status: approvals.status,
      reviewedBy: approvals.reviewedBy,
      reviewedAt: approvals.reviewedAt,
      note: approvals.note,
      agentName: agents.name,
      tool: actionAttempts.tool,
      action: actionAttempts.action,
      params: actionAttempts.params,
      explanation: actionAttempts.explanation,
      createdAt: actionAttempts.createdAt,
    })
    .from(approvals)
    .innerJoin(actionAttempts, eq(approvals.attemptId, actionAttempts.id))
    .innerJoin(agents, eq(actionAttempts.agentId, agents.id))
    .where(eq(approvals.status, status))
    .orderBy(desc(actionAttempts.createdAt));

  return NextResponse.json({ approvals: rows }, { status: 200 });
}
