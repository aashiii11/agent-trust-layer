import { desc, eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { db } from '../../../../../db';
import { agents, credentialEvents } from '../../../../../db/schema';
import { isValidUuid } from '../../../../../lib/api-utils';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: 'Invalid agent id' }, { status: 400 });
  }

  const [agentRow] = await db
    .select({ id: agents.id })
    .from(agents)
    .where(eq(agents.id, id))
    .limit(1);

  if (!agentRow) {
    return NextResponse.json({ error: 'Agent not found' }, { status: 404 });
  }

  const events = await db
    .select()
    .from(credentialEvents)
    .where(eq(credentialEvents.agentId, id))
    .orderBy(desc(credentialEvents.createdAt), desc(credentialEvents.id));

  return NextResponse.json({ events }, { status: 200 });
}
