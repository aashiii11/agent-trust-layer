import { eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { db } from '../../../../../db';
import { agents, credentialEvents } from '../../../../../db/schema';
import {
  isPlainObject,
  isValidUuid,
  requireAdminToken,
} from '../../../../../lib/api-utils';
import { generateApiKey } from '../../../../../lib/credentials';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

class AgentNotFoundError extends Error {
  constructor() {
    super('Agent not found');
  }
}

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
    return NextResponse.json({ error: 'Invalid agent id' }, { status: 400 });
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

  if (rawBody.note !== undefined && typeof rawBody.note !== 'string') {
    return NextResponse.json(
      { error: 'note must be a string' },
      { status: 400 },
    );
  }
  const note =
    typeof rawBody.note === 'string' && rawBody.note.trim() !== ''
      ? rawBody.note.trim()
      : null;

  if (rawBody.action === 'rotate') {
    let expiresInDays = 90;
    if (rawBody.expiresInDays !== undefined) {
      if (
        typeof rawBody.expiresInDays !== 'number' ||
        !Number.isFinite(rawBody.expiresInDays) ||
        rawBody.expiresInDays < 1 ||
        rawBody.expiresInDays > 365
      ) {
        return NextResponse.json(
          { error: 'expiresInDays must be a number between 1 and 365' },
          { status: 400 },
        );
      }
      expiresInDays = rawBody.expiresInDays;
    }

    const { plainKey, apiKeyHash } = generateApiKey();
    const newExpiresAt = new Date(
      Date.now() + expiresInDays * 24 * 60 * 60 * 1000,
    );

    try {
      await db.transaction(async (tx) => {
        const [agentRow] = await tx
          .select({
            id: agents.id,
            credentialExpiresAt: agents.credentialExpiresAt,
          })
          .from(agents)
          .where(eq(agents.id, id))
          .limit(1);

        if (!agentRow) {
          throw new AgentNotFoundError();
        }

        await tx
          .update(agents)
          .set({
            apiKeyHash,
            credentialExpiresAt: newExpiresAt,
          })
          .where(eq(agents.id, id));

        await tx.insert(credentialEvents).values({
          agentId: id,
          eventType: 'rotated',
          previousExpiresAt: agentRow.credentialExpiresAt,
          newExpiresAt,
          note,
        });
      });
    } catch (error) {
      if (error instanceof AgentNotFoundError) {
        return NextResponse.json({ error: 'Agent not found' }, { status: 404 });
      }
      throw error;
    }

    return NextResponse.json(
      {
        agentId: id,
        apiKey: plainKey,
        expiresAt: newExpiresAt.toISOString(),
      },
      {
        status: 200,
        headers: { 'Cache-Control': 'no-store' },
      },
    );
  }

  if (rawBody.action === 'set_expiry') {
    if (typeof rawBody.expiresAt !== 'string') {
      return NextResponse.json(
        { error: 'expiresAt must be an ISO date string' },
        { status: 400 },
      );
    }

    const parsedExpiresAt = new Date(rawBody.expiresAt);
    if (Number.isNaN(parsedExpiresAt.getTime())) {
      return NextResponse.json(
        { error: 'expiresAt must be a valid ISO date string' },
        { status: 400 },
      );
    }

    try {
      await db.transaction(async (tx) => {
        const [agentRow] = await tx
          .select({
            id: agents.id,
            credentialExpiresAt: agents.credentialExpiresAt,
          })
          .from(agents)
          .where(eq(agents.id, id))
          .limit(1);

        if (!agentRow) {
          throw new AgentNotFoundError();
        }

        await tx
          .update(agents)
          .set({ credentialExpiresAt: parsedExpiresAt })
          .where(eq(agents.id, id));

        await tx.insert(credentialEvents).values({
          agentId: id,
          eventType: 'expiry_set',
          previousExpiresAt: agentRow.credentialExpiresAt,
          newExpiresAt: parsedExpiresAt,
          note,
        });
      });
    } catch (error) {
      if (error instanceof AgentNotFoundError) {
        return NextResponse.json({ error: 'Agent not found' }, { status: 404 });
      }
      throw error;
    }

    return NextResponse.json(
      {
        agentId: id,
        expiresAt: parsedExpiresAt.toISOString(),
      },
      { status: 200 },
    );
  }

  return NextResponse.json(
    { error: "action must be 'rotate' or 'set_expiry'" },
    { status: 400 },
  );
}
