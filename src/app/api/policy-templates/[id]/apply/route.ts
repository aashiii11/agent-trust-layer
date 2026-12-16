import { NextResponse } from 'next/server';
import { db } from '../../../../../db';
import { policies } from '../../../../../db/schema';
import { compilePolicy } from '../../../../../engine/policy';
import { findPolicyTemplate } from '../../../../../engine/policy-templates';
import { requireAdminToken } from '../../../../../lib/api-utils';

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
  const template = findPolicyTemplate(id);
  if (!template) {
    return NextResponse.json(
      { error: 'Policy template not found' },
      { status: 404 },
    );
  }

  const compiledRows: Array<{
    sourceText: string;
    compiledRule: Record<string, unknown>;
    effect: 'deny' | 'require_approval';
  }> = [];

  for (const sentence of template.policies) {
    const compiled = compilePolicy(sentence);
    if (!compiled.ok) {
      return NextResponse.json({ error: compiled.error }, { status: 400 });
    }
    compiledRows.push({
      sourceText: sentence.trim(),
      compiledRule: compiled.rule as unknown as Record<string, unknown>,
      effect: compiled.rule.effect,
    });
  }

  const result = await db.transaction(async (tx) => {
    const existing = await tx
      .select({ sourceText: policies.sourceText })
      .from(policies);
    const existingSet = new Set(
      existing.map((row) => row.sourceText.trim().toLowerCase()),
    );

    const toInsert = [];
    let skipped = 0;

    for (const candidate of compiledRows) {
      const key = candidate.sourceText.toLowerCase();
      if (existingSet.has(key)) {
        skipped += 1;
        continue;
      }
      existingSet.add(key);
      toInsert.push(candidate);
    }

    const inserted =
      toInsert.length > 0
        ? await tx.insert(policies).values(toInsert).returning()
        : [];

    return {
      added: inserted.length,
      skipped,
      policies: inserted,
    };
  });

  return NextResponse.json(result, { status: 200 });
}
