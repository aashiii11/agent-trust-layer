import { and, eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { db } from '../../../../db';
import { actionAttempts, agents, approvals } from '../../../../db/schema';
import {
  extractBearerToken,
  isValidUuid,
  sha256Hex,
} from '../../../../lib/api-utils';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const apiKey = extractBearerToken(request);
  if (!apiKey) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const [agentRow] = await db
    .select({ id: agents.id })
    .from(agents)
    .where(eq(agents.apiKeyHash, sha256Hex(apiKey)))
    .limit(1);

  if (!agentRow) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: 'Attempt not found' }, { status: 404 });
  }

  const [row] = await db
    .select({
      decision: actionAttempts.decision,
      reasonCode: actionAttempts.reasonCode,
      explanation: actionAttempts.explanation,
      approvalStatus: approvals.status,
    })
    .from(actionAttempts)
    .leftJoin(approvals, eq(approvals.attemptId, actionAttempts.id))
    .where(
      and(eq(actionAttempts.id, id), eq(actionAttempts.agentId, agentRow.id)),
    )
    .limit(1);

  if (!row) {
    return NextResponse.json({ error: 'Attempt not found' }, { status: 404 });
  }

  return NextResponse.json(
    {
      decision: row.decision,
      reasonCode: row.reasonCode,
      explanation: row.explanation,
      approval: row.approvalStatus ? { status: row.approvalStatus } : null,
    },
    { status: 200 },
  );
}
