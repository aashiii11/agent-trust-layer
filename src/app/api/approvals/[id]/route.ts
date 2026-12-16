import { and, eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { db } from '../../../../db';
import { approvals } from '../../../../db/schema';
import {
  isPlainObject,
  isValidUuid,
  requireAdminToken,
} from '../../../../lib/api-utils';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const authError = requireAdminToken(request);
  if (authError) {
    return authError;
  }

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: 'Approval not found' }, { status: 404 });
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  if (!isPlainObject(rawBody)) {
    return NextResponse.json(
      { error: 'Request body must be a JSON object' },
      { status: 400 },
    );
  }

  if (rawBody.decision !== 'approved' && rawBody.decision !== 'rejected') {
    return NextResponse.json(
      { error: "decision must be 'approved' or 'rejected'" },
      { status: 400 },
    );
  }

  if (
    typeof rawBody.reviewedBy !== 'string' ||
    rawBody.reviewedBy.trim() === ''
  ) {
    return NextResponse.json(
      { error: 'reviewedBy must be a non-empty string' },
      { status: 400 },
    );
  }

  if (rawBody.note !== undefined && typeof rawBody.note !== 'string') {
    return NextResponse.json(
      { error: 'note must be a string' },
      { status: 400 },
    );
  }

  const [updated] = await db
    .update(approvals)
    .set({
      status: rawBody.decision,
      reviewedBy: rawBody.reviewedBy.trim(),
      reviewedAt: new Date(),
      note: rawBody.note !== undefined ? rawBody.note : null,
    })
    .where(and(eq(approvals.id, id), eq(approvals.status, 'pending')))
    .returning();

  if (!updated) {
    const [existing] = await db
      .select({ id: approvals.id })
      .from(approvals)
      .where(eq(approvals.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json(
        { error: 'Approval not found' },
        { status: 404 },
      );
    }

    return NextResponse.json({ error: 'already reviewed' }, { status: 409 });
  }

  return NextResponse.json({ approval: updated }, { status: 200 });
}
