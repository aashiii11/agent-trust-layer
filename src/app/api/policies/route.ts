import { desc } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { db } from '../../../db';
import { policies } from '../../../db/schema';
import { compilePolicy } from '../../../engine/policy';
import { isPlainObject, requireAdminToken } from '../../../lib/api-utils';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const rows = await db
    .select()
    .from(policies)
    .orderBy(desc(policies.createdAt));

  return NextResponse.json({ policies: rows }, { status: 200 });
}

export async function POST(request: Request) {
  const authError = requireAdminToken(request);
  if (authError) {
    return authError;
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

  if (typeof rawBody.text !== 'string') {
    return NextResponse.json(
      { error: 'text must be a string' },
      { status: 400 },
    );
  }

  if (rawBody.dryRun !== undefined && typeof rawBody.dryRun !== 'boolean') {
    return NextResponse.json(
      { error: 'dryRun must be a boolean' },
      { status: 400 },
    );
  }

  const compiled = compilePolicy(rawBody.text);
  if (!compiled.ok) {
    return NextResponse.json({ error: compiled.error }, { status: 400 });
  }

  if (rawBody.dryRun === true) {
    return NextResponse.json(
      { dryRun: true, compiledRule: compiled.rule },
      { status: 200 },
    );
  }

  const [inserted] = await db
    .insert(policies)
    .values({
      sourceText: rawBody.text.trim(),
      compiledRule: compiled.rule,
      effect: compiled.rule.effect,
    })
    .returning();

  return NextResponse.json({ policy: inserted }, { status: 201 });
}
