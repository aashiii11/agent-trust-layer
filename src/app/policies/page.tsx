import { desc } from 'drizzle-orm';
import {
  PoliciesClient,
  type PolicyListItem,
} from '../../components/PoliciesClient';
import { db } from '../../db';
import { policies } from '../../db/schema';

export const dynamic = 'force-dynamic';

export default async function PoliciesPage() {
  const rows = await db
    .select()
    .from(policies)
    .orderBy(desc(policies.createdAt));

  const initialPolicies: PolicyListItem[] = rows.map((row) => ({
    id: row.id,
    sourceText: row.sourceText,
    compiledRule: row.compiledRule,
    effect: row.effect,
    enabled: row.enabled,
    createdAt: row.createdAt.toISOString(),
  }));

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-900">
          Policies
        </h1>
        <p className="mt-1 text-sm text-zinc-600">
          Deterministic plain-language rules that override permissions or
          require human approval.
        </p>
      </div>
      <PoliciesClient initialPolicies={initialPolicies} />
    </div>
  );
}
