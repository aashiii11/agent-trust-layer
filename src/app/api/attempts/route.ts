import { and, asc, count, eq, gte } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { db } from '../../../db';
import {
  actionAttempts,
  agents,
  approvals,
  permissions,
  policies,
  sessions,
  toolActions,
  tools,
} from '../../../db/schema';
import { decide } from '../../../engine/decide';
import type {
  CompiledPolicyRule,
  Decision,
  PolicyDecisionInput,
} from '../../../engine/types';
import {
  extractBearerToken,
  isPlainObject,
  isValidUuid,
  sha256Hex,
} from '../../../lib/api-utils';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

class SessionNotFoundError extends Error {
  constructor() {
    super('sessionId not found for this agent');
  }
}

function statusForDecision(decision: Decision): number {
  switch (decision) {
    case 'ALLOW':
      return 200;
    case 'HOLD':
      return 202;
    case 'DENY':
      return 403;
  }
}

function isMatchingCompiledRule(
  rawRule: unknown,
  agentName: string,
  tool: string,
  action: string,
): rawRule is CompiledPolicyRule {
  if (!isPlainObject(rawRule)) {
    return false;
  }
  if (rawRule.effect !== 'deny' && rawRule.effect !== 'require_approval') {
    return false;
  }
  if (rawRule.agent !== '*' && rawRule.agent !== agentName) {
    return false;
  }
  if (rawRule.tool !== tool) {
    return false;
  }
  if (rawRule.action !== '*' && rawRule.action !== action) {
    return false;
  }
  if (
    rawRule.amountOver !== undefined &&
    (typeof rawRule.amountOver !== 'number' ||
      !Number.isFinite(rawRule.amountOver))
  ) {
    return false;
  }
  return true;
}

export async function POST(request: Request) {
  // 1. Parse and validate JSON body.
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

  if (typeof rawBody.tool !== 'string' || rawBody.tool.trim() === '') {
    return NextResponse.json(
      { error: 'tool must be a non-empty string' },
      { status: 400 },
    );
  }

  if (typeof rawBody.action !== 'string' || rawBody.action.trim() === '') {
    return NextResponse.json(
      { error: 'action must be a non-empty string' },
      { status: 400 },
    );
  }

  if (rawBody.params !== undefined && !isPlainObject(rawBody.params)) {
    return NextResponse.json(
      { error: 'params must be a plain object' },
      { status: 400 },
    );
  }

  if (
    rawBody.sessionId !== undefined &&
    typeof rawBody.sessionId !== 'string'
  ) {
    return NextResponse.json(
      { error: 'sessionId must be a string' },
      { status: 400 },
    );
  }

  if (
    rawBody.sessionLabel !== undefined &&
    typeof rawBody.sessionLabel !== 'string'
  ) {
    return NextResponse.json(
      { error: 'sessionLabel must be a string' },
      { status: 400 },
    );
  }

  const tool = rawBody.tool.trim();
  const action = rawBody.action.trim();
  const params = (rawBody.params ?? {}) as {
    amount?: number;
    [key: string]: unknown;
  };
  const requestedSessionId = rawBody.sessionId?.trim();
  const sessionLabel =
    rawBody.sessionLabel && rawBody.sessionLabel.trim() !== ''
      ? rawBody.sessionLabel.trim()
      : 'API session';

  // 2. Authenticate via Authorization: Bearer <key> (SHA-256 lookup, no audit row on 401).
  const apiKey = extractBearerToken(request);

  if (!apiKey) {
    const unauthenticatedResult = decide({
      agent: null,
      tool,
      action,
      actionInfo: null,
      permission: null,
      params,
      usedToday: 0,
      now: new Date(),
    });
    return NextResponse.json(unauthenticatedResult, { status: 401 });
  }

  const apiKeyHash = sha256Hex(apiKey);
  const [agentRow] = await db
    .select({
      id: agents.id,
      name: agents.name,
      status: agents.status,
      credentialExpiresAt: agents.credentialExpiresAt,
    })
    .from(agents)
    .where(eq(agents.apiKeyHash, apiKeyHash))
    .limit(1);

  if (!agentRow) {
    const unauthenticatedResult = decide({
      agent: null,
      tool,
      action,
      actionInfo: null,
      permission: null,
      params,
      usedToday: 0,
      now: new Date(),
    });
    return NextResponse.json(unauthenticatedResult, { status: 401 });
  }

  // 3. Load tool, tool_actions row, agent permission row, and enabled matching policies.
  const [[toolRow], enabledPolicies] = await Promise.all([
    db
      .select({ id: tools.id })
      .from(tools)
      .where(eq(tools.name, tool))
      .limit(1),
    db
      .select({
        id: policies.id,
        sourceText: policies.sourceText,
        compiledRule: policies.compiledRule,
      })
      .from(policies)
      .where(eq(policies.enabled, true))
      .orderBy(asc(policies.createdAt), asc(policies.id)),
  ]);

  let actionInfo: { isDestructive: boolean } | null = null;
  let permission: {
    limitType: 'none' | 'max_amount' | 'max_per_day';
    limitValue: number | null;
  } | null = null;

  if (toolRow) {
    const [[actionRow], [permissionRow]] = await Promise.all([
      db
        .select({ isDestructive: toolActions.isDestructive })
        .from(toolActions)
        .where(
          and(
            eq(toolActions.toolId, toolRow.id),
            eq(toolActions.action, action),
          ),
        )
        .limit(1),
      db
        .select({
          limitType: permissions.limitType,
          limitValue: permissions.limitValue,
        })
        .from(permissions)
        .where(
          and(
            eq(permissions.agentId, agentRow.id),
            eq(permissions.toolId, toolRow.id),
            eq(permissions.action, action),
          ),
        )
        .limit(1),
    ]);

    actionInfo = actionRow ? { isDestructive: actionRow.isDestructive } : null;
    permission = permissionRow
      ? {
          limitType: permissionRow.limitType,
          limitValue: permissionRow.limitValue,
        }
      : null;
  }

  const matchingPolicies: PolicyDecisionInput[] = [];
  for (const row of enabledPolicies) {
    if (isMatchingCompiledRule(row.compiledRule, agentRow.name, tool, action)) {
      matchingPolicies.push({
        id: row.id,
        effect: row.compiledRule.effect,
        amountOver: row.compiledRule.amountOver,
        sourceText: row.sourceText,
      });
    }
  }

  // 4. Count ALLOW attempts since 00:00 UTC today only for max_per_day limits.
  const now = new Date();
  let usedToday = 0;

  if (permission?.limitType === 'max_per_day') {
    const startOfUtcDay = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
    );
    const [{ total }] = await db
      .select({ total: count() })
      .from(actionAttempts)
      .where(
        and(
          eq(actionAttempts.agentId, agentRow.id),
          eq(actionAttempts.tool, tool),
          eq(actionAttempts.action, action),
          eq(actionAttempts.decision, 'ALLOW'),
          gte(actionAttempts.createdAt, startOfUtcDay),
        ),
      );
    usedToday = Number(total);
  }

  // 5. Evaluate pure decision function.
  const result = decide({
    agent: {
      status: agentRow.status,
      credentialExpiresAt: agentRow.credentialExpiresAt,
    },
    tool,
    action,
    actionInfo,
    permission,
    params,
    usedToday,
    now,
    policies: matchingPolicies,
  });

  const matchedPolicyId = result.matchedPolicyId ?? null;

  // 6. Persist session (if needed), append-only action_attempts row, and pending approval if HOLD.
  try {
    const persisted = await db.transaction(async (tx) => {
      let resolvedSessionId: string;

      if (requestedSessionId !== undefined) {
        if (!isValidUuid(requestedSessionId)) {
          throw new SessionNotFoundError();
        }
        const [existingSession] = await tx
          .select({ id: sessions.id })
          .from(sessions)
          .where(
            and(
              eq(sessions.id, requestedSessionId),
              eq(sessions.agentId, agentRow.id),
            ),
          )
          .limit(1);

        if (!existingSession) {
          throw new SessionNotFoundError();
        }
        resolvedSessionId = existingSession.id;
      } else {
        const [createdSession] = await tx
          .insert(sessions)
          .values({
            agentId: agentRow.id,
            label: sessionLabel,
          })
          .returning({ id: sessions.id });
        resolvedSessionId = createdSession.id;
      }

      const [attempt] = await tx
        .insert(actionAttempts)
        .values({
          sessionId: resolvedSessionId,
          agentId: agentRow.id,
          tool,
          action,
          params,
          decision: result.decision,
          reasonCode: result.reasonCode,
          explanation: result.explanation,
          matchedPolicyId,
        })
        .returning({ id: actionAttempts.id });

      let approvalId: string | null = null;
      if (result.decision === 'HOLD') {
        const [approval] = await tx
          .insert(approvals)
          .values({
            attemptId: attempt.id,
            status: 'pending',
          })
          .returning({ id: approvals.id });
        approvalId = approval.id;
      }

      return {
        attemptId: attempt.id,
        sessionId: resolvedSessionId,
        approvalId,
      };
    });

    // 7. Return decision payload with mapped HTTP status.
    return NextResponse.json(
      {
        decision: result.decision,
        reasonCode: result.reasonCode,
        explanation: result.explanation,
        matchedPolicyId,
        attemptId: persisted.attemptId,
        sessionId: persisted.sessionId,
        approvalId: persisted.approvalId,
      },
      { status: statusForDecision(result.decision) },
    );
  } catch (error) {
    if (error instanceof SessionNotFoundError) {
      return NextResponse.json(
        { error: 'sessionId not found for this agent' },
        { status: 400 },
      );
    }
    throw error;
  }
}
