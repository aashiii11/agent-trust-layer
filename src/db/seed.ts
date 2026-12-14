import 'dotenv/config';
import { createHash, randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { count } from 'drizzle-orm';
import { db, pool } from './index';
import {
  actionAttempts,
  agents,
  approvals,
  permissions,
  policies,
  sessions,
  toolActions,
  tools,
} from './schema';

const SEED_AGENTS: Array<{
  name: string;
  owner: string;
  description: string;
  status: 'active' | 'disabled';
}> = [
  {
    name: 'support-bot',
    owner: 'Customer Support',
    description: 'Handles support tickets, customer emails, and CRM lookups.',
    status: 'active',
  },
  {
    name: 'finance-bot',
    owner: 'Finance Operations',
    description: 'Reviews payments, issues bounded refunds, and manages invoices.',
    status: 'active',
  },
  {
    name: 'marketing-bot',
    owner: 'Growth Marketing',
    description: 'Sends outbound email/SMS campaigns and posts Slack updates.',
    status: 'active',
  },
  {
    name: 'ops-bot',
    owner: 'Platform Engineering',
    description: 'Performs file operations, database queries, and server restarts.',
    status: 'active',
  },
  {
    name: 'legacy-bot',
    owner: 'Platform Engineering',
    description: 'Decommissioned agent kept disabled for audit traceability.',
    status: 'disabled',
  },
];

const SEED_TOOLS: Array<{
  name: string;
  description: string;
  actions: string[];
}> = [
  {
    name: 'email',
    description: 'Read, draft, and send outbound email messages.',
    actions: ['read', 'send', 'draft'],
  },
  {
    name: 'sms',
    description: 'Send transactional and campaign SMS messages.',
    actions: ['send'],
  },
  {
    name: 'slack',
    description: 'Post notifications and status updates to Slack channels.',
    actions: ['post_message'],
  },
  {
    name: 'files',
    description: 'Read, write, and delete files in managed storage.',
    actions: ['read', 'write', 'delete'],
  },
  {
    name: 'database',
    description: 'Run queries and manage records in relational databases.',
    actions: ['query', 'delete_rows'],
  },
  {
    name: 'payments',
    description: 'Inspect payment transactions and issue customer refunds.',
    actions: ['view', 'refund'],
  },
  {
    name: 'invoices',
    description: 'View existing billing invoices and create new invoices.',
    actions: ['view', 'create'],
  },
  {
    name: 'crm',
    description: 'Read and update customer records in the CRM.',
    actions: ['read', 'update'],
  },
  {
    name: 'tickets',
    description: 'Read, update, and close customer support tickets.',
    actions: ['read', 'update', 'close'],
  },
  {
    name: 'calendar',
    description: 'Inspect schedules and create calendar events.',
    actions: ['read', 'create'],
  },
  {
    name: 'web_search',
    description: 'Search public web sources for reference information.',
    actions: ['search'],
  },
  {
    name: 'server',
    description: 'Restart services and deploy application builds.',
    actions: ['restart', 'deploy'],
  },
];

const DESTRUCTIVE_ACTIONS = new Set([
  'files.delete',
  'database.delete_rows',
  'payments.refund',
  'server.restart',
  'server.deploy',
]);

const SEED_PERMISSIONS: Array<{
  agentName: string;
  toolName: string;
  action: string;
  limitType?: 'none' | 'max_amount' | 'max_per_day';
  limitValue?: number;
}> = [
  // support-bot
  { agentName: 'support-bot', toolName: 'tickets', action: 'read' },
  { agentName: 'support-bot', toolName: 'tickets', action: 'update' },
  { agentName: 'support-bot', toolName: 'tickets', action: 'close' },
  { agentName: 'support-bot', toolName: 'email', action: 'read' },
  {
    agentName: 'support-bot',
    toolName: 'email',
    action: 'send',
    limitType: 'max_per_day',
    limitValue: 20,
  },
  { agentName: 'support-bot', toolName: 'crm', action: 'read' },

  // finance-bot
  { agentName: 'finance-bot', toolName: 'payments', action: 'view' },
  {
    agentName: 'finance-bot',
    toolName: 'payments',
    action: 'refund',
    limitType: 'max_amount',
    limitValue: 5000,
  },
  { agentName: 'finance-bot', toolName: 'invoices', action: 'view' },
  { agentName: 'finance-bot', toolName: 'invoices', action: 'create' },

  // marketing-bot
  {
    agentName: 'marketing-bot',
    toolName: 'email',
    action: 'send',
    limitType: 'max_per_day',
    limitValue: 100,
  },
  {
    agentName: 'marketing-bot',
    toolName: 'sms',
    action: 'send',
    limitType: 'max_per_day',
    limitValue: 50,
  },
  { agentName: 'marketing-bot', toolName: 'slack', action: 'post_message' },

  // ops-bot
  { agentName: 'ops-bot', toolName: 'files', action: 'read' },
  { agentName: 'ops-bot', toolName: 'files', action: 'write' },
  { agentName: 'ops-bot', toolName: 'database', action: 'query' },
  { agentName: 'ops-bot', toolName: 'server', action: 'restart' },
];

function generateApiKey(): { plainKey: string; apiKeyHash: string } {
  const plainKey = `atl_${randomBytes(16).toString('hex')}`;
  const apiKeyHash = createHash('sha256').update(plainKey).digest('hex');
  return { plainKey, apiKeyHash };
}

async function seed() {
  const generatedKeys: Array<{ name: string; status: string; plainKey: string }> =
    [];

  await db.transaction(async (tx) => {
    // Clear seeded tables in foreign-key order (never modify/delete append-only action_attempts).
    await tx.delete(permissions);
    await tx.delete(toolActions);
    await tx.delete(tools);
    await tx.delete(agents);

    const agentRows = SEED_AGENTS.map((agent) => {
      const { plainKey, apiKeyHash } = generateApiKey();
      generatedKeys.push({
        name: agent.name,
        status: agent.status,
        plainKey,
      });
      return {
        ...agent,
        apiKeyHash,
      };
    });

    const insertedAgents = await tx
      .insert(agents)
      .values(agentRows)
      .returning({ id: agents.id, name: agents.name });
    const agentIdByName = new Map(insertedAgents.map((a) => [a.name, a.id]));

    const insertedTools = await tx
      .insert(tools)
      .values(
        SEED_TOOLS.map(({ name, description }) => ({
          name,
          description,
        })),
      )
      .returning({ id: tools.id, name: tools.name });
    const toolIdByName = new Map(insertedTools.map((t) => [t.name, t.id]));

    const toolActionRows = SEED_TOOLS.flatMap((tool) => {
      const toolId = toolIdByName.get(tool.name)!;
      return tool.actions.map((action) => ({
        toolId,
        action,
        isDestructive: DESTRUCTIVE_ACTIONS.has(`${tool.name}.${action}`),
      }));
    });
    await tx.insert(toolActions).values(toolActionRows);

    const permissionRows = SEED_PERMISSIONS.map((perm) => ({
      agentId: agentIdByName.get(perm.agentName)!,
      toolId: toolIdByName.get(perm.toolName)!,
      action: perm.action,
      limitType: perm.limitType ?? 'none',
      limitValue: perm.limitValue ?? null,
    }));
    await tx.insert(permissions).values(permissionRows);
  });

  const keysFileContent = [
    '# Generated by src/db/seed.ts - keep secret and do not commit',
    ...generatedKeys.map((k) => `${k.name} (${k.status}): ${k.plainKey}`),
    '',
  ].join('\n');
  writeFileSync(join(process.cwd(), '.agent-keys.txt'), keysFileContent, {
    encoding: 'utf8',
    mode: 0o600,
  });

  console.log('Generated agent API keys (saved to .agent-keys.txt):');
  for (const entry of generatedKeys) {
    console.log(`  ${entry.name} (${entry.status}): ${entry.plainKey}`);
  }

  const tables = [
    ['agents', agents],
    ['tools', tools],
    ['tool_actions', toolActions],
    ['permissions', permissions],
    ['policies', policies],
    ['sessions', sessions],
    ['action_attempts', actionAttempts],
    ['approvals', approvals],
  ] as const;

  console.log('\nTable row counts:');
  for (const [tableName, table] of tables) {
    const [{ total }] = await db.select({ total: count() }).from(table);
    console.log(`  ${tableName}: ${total}`);
  }
}

seed()
  .catch((error) => {
    console.error('Seed failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
