import { and, asc, count, desc, eq } from 'drizzle-orm';
import { db } from '../db';
import {
  actionAttempts,
  agents,
  credentialEvents,
  permissions,
  policies,
  toolActions,
  tools,
} from '../db/schema';

export async function fetchAgentsOverview() {
  const rows = await db
    .select({
      id: agents.id,
      name: agents.name,
      owner: agents.owner,
      description: agents.description,
      status: agents.status,
      credentialExpiresAt: agents.credentialExpiresAt,
      permissionCount: count(permissions.id),
    })
    .from(agents)
    .leftJoin(permissions, eq(permissions.agentId, agents.id))
    .groupBy(
      agents.id,
      agents.name,
      agents.owner,
      agents.description,
      agents.status,
      agents.credentialExpiresAt,
    )
    .orderBy(asc(agents.name));

  return { rows, nowMs: Date.now() };
}

export async function fetchAgentDetail(id: string) {
  const [agent] = await db
    .select({
      id: agents.id,
      name: agents.name,
      owner: agents.owner,
      description: agents.description,
      status: agents.status,
      credentialExpiresAt: agents.credentialExpiresAt,
      createdAt: agents.createdAt,
    })
    .from(agents)
    .where(eq(agents.id, id))
    .limit(1);

  if (!agent) {
    return null;
  }

  const [scopedPermissions, recentAttempts, rawCredentialEvents] =
    await Promise.all([
      db
        .select({
          id: permissions.id,
          toolName: tools.name,
          action: permissions.action,
          limitType: permissions.limitType,
          limitValue: permissions.limitValue,
          isDestructive: toolActions.isDestructive,
        })
        .from(permissions)
        .innerJoin(tools, eq(permissions.toolId, tools.id))
        .leftJoin(
          toolActions,
          and(
            eq(toolActions.toolId, permissions.toolId),
            eq(toolActions.action, permissions.action),
          ),
        )
        .where(eq(permissions.agentId, agent.id))
        .orderBy(asc(tools.name), asc(permissions.action)),
      db
        .select({
          id: actionAttempts.id,
          sessionId: actionAttempts.sessionId,
          tool: actionAttempts.tool,
          action: actionAttempts.action,
          params: actionAttempts.params,
          decision: actionAttempts.decision,
          reasonCode: actionAttempts.reasonCode,
          explanation: actionAttempts.explanation,
          policyText: policies.sourceText,
          createdAt: actionAttempts.createdAt,
        })
        .from(actionAttempts)
        .leftJoin(policies, eq(actionAttempts.matchedPolicyId, policies.id))
        .where(eq(actionAttempts.agentId, agent.id))
        .orderBy(desc(actionAttempts.createdAt))
        .limit(20),
      db
        .select()
        .from(credentialEvents)
        .where(eq(credentialEvents.agentId, agent.id))
        .orderBy(desc(credentialEvents.createdAt), desc(credentialEvents.id)),
    ]);

  return {
    agent,
    scopedPermissions,
    recentAttempts,
    rawCredentialEvents,
    nowMs: Date.now(),
  };
}
