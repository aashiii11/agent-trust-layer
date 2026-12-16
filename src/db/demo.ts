import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { db, pool } from './index';
import { agents } from './schema';

interface AttemptResponse {
  decision: 'ALLOW' | 'DENY' | 'HOLD';
  reasonCode: string;
  explanation: string;
  matchedPolicyId: string | null;
  attemptId: string;
  sessionId: string;
  approvalId: string | null;
}

const BASE_URL = (process.env.BASE_URL ?? 'http://localhost:3000').replace(
  /\/+$/,
  '',
);

function loadAgentKeys(): Record<string, string> {
  const keysPath = join(process.cwd(), '.agent-keys.txt');
  const raw = readFileSync(keysPath, 'utf8');
  const keys: Record<string, string> = {};

  for (const line of raw.split(/\r?\n/)) {
    const match = line.match(/^(\S+)\s+\([^)]+\):\s+(atl_\S+)$/);
    if (match) {
      keys[match[1]] = match[2];
    }
  }

  for (const required of [
    'finance-bot',
    'marketing-bot',
    'ops-bot',
    'support-bot',
    'legacy-bot',
  ]) {
    if (!keys[required]) {
      throw new Error(`Missing key for "${required}" in .agent-keys.txt`);
    }
  }

  return keys;
}

async function apiJson<T>(
  path: string,
  init: RequestInit,
  expectedStatuses: number[],
): Promise<{ status: number; data: T }> {
  let response: Response;
  try {
    response = await fetch(`${BASE_URL}${path}`, init);
  } catch (error) {
    throw new Error(
      `Failed to connect to ${BASE_URL}${path}. Ensure the dev server is running (${error instanceof Error ? error.message : String(error)}).`,
    );
  }

  const text = await response.text();
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(text);
  } catch {
    // non-JSON response
  }

  if (!expectedStatuses.includes(response.status)) {
    throw new Error(
      `Unexpected HTTP ${response.status} on ${init.method ?? 'GET'} ${path}: ${text}`,
    );
  }

  return { status: response.status, data: parsed as T };
}

async function createPolicy(adminToken: string, text: string): Promise<string> {
  const { data } = await apiJson<{ policy: { id: string } }>(
    '/api/policies',
    {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-admin-token': adminToken,
      },
      body: JSON.stringify({ text }),
    },
    [201],
  );
  return data.policy.id;
}

async function setPolicyEnabled(
  adminToken: string,
  policyId: string,
  enabled: boolean,
): Promise<void> {
  await apiJson(
    `/api/policies/${policyId}`,
    {
      method: 'PATCH',
      headers: {
        'content-type': 'application/json',
        'x-admin-token': adminToken,
      },
      body: JSON.stringify({ enabled }),
    },
    [200],
  );
}

async function reviewApproval(
  adminToken: string,
  approvalId: string,
  decision: 'approved' | 'rejected',
  note?: string,
): Promise<void> {
  await apiJson(
    `/api/approvals/${approvalId}`,
    {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-admin-token': adminToken,
      },
      body: JSON.stringify({
        decision,
        reviewedBy: 'demo-admin',
        ...(note !== undefined ? { note } : {}),
      }),
    },
    [200],
  );
}

async function demo() {
  const adminToken = process.env.ADMIN_TOKEN;
  if (!adminToken || adminToken.trim() === '') {
    throw new Error('ADMIN_TOKEN is missing from .env');
  }

  const agentKeys = loadAgentKeys();

  // 1. Create the two baseline governance policies.
  const refundCapPolicyId = await createPolicy(
    adminToken,
    'Deny any agent payments.refund over 2000',
  );
  await createPolicy(
    adminToken,
    'Require approval for any agent invoices.create above 10000',
  );

  // Track sessionId per (scenario, agent) so the first call creates the session
  // with sessionLabel and all subsequent calls for that agent reuse sessionId.
  const sessionIds = new Map<string, string>();
  const decisionCounts = new Map<string, number>();
  const reasonCounts = new Map<string, number>();
  let totalAttempts = 0;

  async function sendAttempt(options: {
    scenario: string;
    agent: string;
    tool: string;
    action: string;
    params?: Record<string, unknown>;
    expectedDecision: 'ALLOW' | 'DENY' | 'HOLD';
    expectedReasonCode: string;
  }): Promise<AttemptResponse> {
    const sessionKey = `${options.scenario}::${options.agent}`;
    const existingSessionId = sessionIds.get(sessionKey);

    const payload: Record<string, unknown> = {
      tool: options.tool,
      action: options.action,
      ...(options.params !== undefined ? { params: options.params } : {}),
      ...(existingSessionId
        ? { sessionId: existingSessionId }
        : { sessionLabel: options.scenario }),
    };

    const { data } = await apiJson<AttemptResponse>(
      '/api/attempts',
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${agentKeys[options.agent]}`,
        },
        body: JSON.stringify(payload),
      },
      [200, 202, 403],
    );

    if (!existingSessionId) {
      sessionIds.set(sessionKey, data.sessionId);
    }

    if (
      data.decision !== options.expectedDecision ||
      data.reasonCode !== options.expectedReasonCode
    ) {
      throw new Error(
        `Scenario "${options.scenario}" (${options.agent} ${options.tool}.${options.action}) expected ${options.expectedDecision}/${options.expectedReasonCode}, got ${data.decision}/${data.reasonCode}: ${data.explanation}`,
      );
    }

    totalAttempts += 1;
    decisionCounts.set(
      data.decision,
      (decisionCounts.get(data.decision) ?? 0) + 1,
    );
    reasonCounts.set(
      data.reasonCode,
      (reasonCounts.get(data.reasonCode) ?? 0) + 1,
    );

    return data;
  }

  // Scenario 1: Morning refund run (finance-bot, 11 attempts)
  await sendAttempt({
    scenario: 'Morning refund run',
    agent: 'finance-bot',
    tool: 'payments',
    action: 'view',
    params: { account: 'acct_101' },
    expectedDecision: 'ALLOW',
    expectedReasonCode: 'ALLOWED',
  });
  await sendAttempt({
    scenario: 'Morning refund run',
    agent: 'finance-bot',
    tool: 'invoices',
    action: 'view',
    params: { customerId: 'cust_884' },
    expectedDecision: 'ALLOW',
    expectedReasonCode: 'ALLOWED',
  });
  await sendAttempt({
    scenario: 'Morning refund run',
    agent: 'finance-bot',
    tool: 'invoices',
    action: 'create',
    params: { customerId: 'cust_884', amount: 3500 },
    expectedDecision: 'ALLOW',
    expectedReasonCode: 'ALLOWED',
  });
  const refund100 = await sendAttempt({
    scenario: 'Morning refund run',
    agent: 'finance-bot',
    tool: 'payments',
    action: 'refund',
    params: { paymentId: 'pay_201', amount: 100, reason: 'Duplicate charge' },
    expectedDecision: 'HOLD',
    expectedReasonCode: 'DESTRUCTIVE_NEEDS_APPROVAL',
  });
  const refund450 = await sendAttempt({
    scenario: 'Morning refund run',
    agent: 'finance-bot',
    tool: 'payments',
    action: 'refund',
    params: { paymentId: 'pay_202', amount: 450, reason: 'Cancelled order' },
    expectedDecision: 'HOLD',
    expectedReasonCode: 'DESTRUCTIVE_NEEDS_APPROVAL',
  });
  await sendAttempt({
    scenario: 'Morning refund run',
    agent: 'finance-bot',
    tool: 'payments',
    action: 'refund',
    params: { paymentId: 'pay_203' },
    expectedDecision: 'DENY',
    expectedReasonCode: 'AMOUNT_MISSING',
  });
  await sendAttempt({
    scenario: 'Morning refund run',
    agent: 'finance-bot',
    tool: 'payments',
    action: 'refund',
    params: {
      paymentId: 'pay_204',
      amount: 3000,
      reason: 'Enterprise credit',
    },
    expectedDecision: 'DENY',
    expectedReasonCode: 'POLICY_DENY',
  });

  // Temporarily pause the 2000 policy cap to exercise the underlying 5000 permission limit
  // (refund 4500 -> DESTRUCTIVE_NEEDS_APPROVAL, refund 9000 -> LIMIT_EXCEEDED_AMOUNT), then restore.
  await setPolicyEnabled(adminToken, refundCapPolicyId, false);
  let refund4500: AttemptResponse;
  try {
    refund4500 = await sendAttempt({
      scenario: 'Morning refund run',
      agent: 'finance-bot',
      tool: 'payments',
      action: 'refund',
      params: {
        paymentId: 'pay_205',
        amount: 4500,
        reason: 'Annual contract adjustment',
      },
      expectedDecision: 'HOLD',
      expectedReasonCode: 'DESTRUCTIVE_NEEDS_APPROVAL',
    });
    await sendAttempt({
      scenario: 'Morning refund run',
      agent: 'finance-bot',
      tool: 'payments',
      action: 'refund',
      params: { paymentId: 'pay_206', amount: 9000, reason: 'Full year refund' },
      expectedDecision: 'DENY',
      expectedReasonCode: 'LIMIT_EXCEEDED_AMOUNT',
    });
  } finally {
    await setPolicyEnabled(adminToken, refundCapPolicyId, true);
  }

  const invoice15k = await sendAttempt({
    scenario: 'Morning refund run',
    agent: 'finance-bot',
    tool: 'invoices',
    action: 'create',
    params: {
      customerId: 'cust_901',
      amount: 15000,
      memo: 'Q4 enterprise renewal',
    },
    expectedDecision: 'HOLD',
    expectedReasonCode: 'POLICY_REQUIRES_APPROVAL',
  });
  await sendAttempt({
    scenario: 'Morning refund run',
    agent: 'finance-bot',
    tool: 'invoices',
    action: 'create',
    params: {
      customerId: 'cust_905',
      amount: 24000,
      memo: 'Annual platform license',
    },
    expectedDecision: 'HOLD',
    expectedReasonCode: 'POLICY_REQUIRES_APPROVAL',
  });

  // Scenario 2: Marketing campaign (marketing-bot, 6 attempts including credential expiry incident)
  await sendAttempt({
    scenario: 'Marketing campaign',
    agent: 'marketing-bot',
    tool: 'slack',
    action: 'post_message',
    params: { channel: '#launches', text: 'Winter release campaign starting' },
    expectedDecision: 'ALLOW',
    expectedReasonCode: 'ALLOWED',
  });
  await sendAttempt({
    scenario: 'Marketing campaign',
    agent: 'marketing-bot',
    tool: 'email',
    action: 'send',
    params: { to: 'vip-list@example.com', subject: 'Winter Release Notes' },
    expectedDecision: 'ALLOW',
    expectedReasonCode: 'ALLOWED',
  });
  await sendAttempt({
    scenario: 'Marketing campaign',
    agent: 'marketing-bot',
    tool: 'email',
    action: 'send',
    params: { to: 'partners@example.com', subject: 'Partner Preview' },
    expectedDecision: 'ALLOW',
    expectedReasonCode: 'ALLOWED',
  });
  await sendAttempt({
    scenario: 'Marketing campaign',
    agent: 'marketing-bot',
    tool: 'sms',
    action: 'send',
    params: { to: '+15550101', body: 'Flash briefing starts at 3pm' },
    expectedDecision: 'ALLOW',
    expectedReasonCode: 'ALLOWED',
  });

  const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
  await db
    .update(agents)
    .set({ credentialExpiresAt: oneHourAgo })
    .where(eq(agents.name, 'marketing-bot'));
  try {
    await sendAttempt({
      scenario: 'Marketing campaign',
      agent: 'marketing-bot',
      tool: 'sms',
      action: 'send',
      params: { to: '+15550102', body: 'Reminder: webinar in 1 hour' },
      expectedDecision: 'DENY',
      expectedReasonCode: 'CREDENTIAL_EXPIRED',
    });
  } finally {
    await db
      .update(agents)
      .set({ credentialExpiresAt: null })
      .where(eq(agents.name, 'marketing-bot'));
  }

  await sendAttempt({
    scenario: 'Marketing campaign',
    agent: 'marketing-bot',
    tool: 'sms',
    action: 'send',
    params: { to: '+15550102', body: 'Reminder: webinar in 1 hour' },
    expectedDecision: 'ALLOW',
    expectedReasonCode: 'ALLOWED',
  });

  // Scenario 3: Ops maintenance (ops-bot, 5 attempts)
  await sendAttempt({
    scenario: 'Ops maintenance',
    agent: 'ops-bot',
    tool: 'files',
    action: 'read',
    params: { path: '/etc/service/config.yaml' },
    expectedDecision: 'ALLOW',
    expectedReasonCode: 'ALLOWED',
  });
  await sendAttempt({
    scenario: 'Ops maintenance',
    agent: 'ops-bot',
    tool: 'files',
    action: 'write',
    params: { path: '/var/log/maintenance-plan.md' },
    expectedDecision: 'ALLOW',
    expectedReasonCode: 'ALLOWED',
  });
  await sendAttempt({
    scenario: 'Ops maintenance',
    agent: 'ops-bot',
    tool: 'database',
    action: 'query',
    params: { sql: 'SELECT count(*) FROM health_checks' },
    expectedDecision: 'ALLOW',
    expectedReasonCode: 'ALLOWED',
  });
  await sendAttempt({
    scenario: 'Ops maintenance',
    agent: 'ops-bot',
    tool: 'server',
    action: 'restart',
    params: { service: 'auth-worker', region: 'ap-southeast-2' },
    expectedDecision: 'HOLD',
    expectedReasonCode: 'DESTRUCTIVE_NEEDS_APPROVAL',
  });
  await sendAttempt({
    scenario: 'Ops maintenance',
    agent: 'ops-bot',
    tool: 'server',
    action: 'restart',
    params: { service: 'billing-cron', region: 'ap-southeast-2' },
    expectedDecision: 'HOLD',
    expectedReasonCode: 'DESTRUCTIVE_NEEDS_APPROVAL',
  });

  // Scenario 4: Support shift (support-bot, 5 attempts)
  await sendAttempt({
    scenario: 'Support shift',
    agent: 'support-bot',
    tool: 'tickets',
    action: 'read',
    params: { ticketId: 'TKT-401' },
    expectedDecision: 'ALLOW',
    expectedReasonCode: 'ALLOWED',
  });
  await sendAttempt({
    scenario: 'Support shift',
    agent: 'support-bot',
    tool: 'crm',
    action: 'read',
    params: { customerId: 'cust_401' },
    expectedDecision: 'ALLOW',
    expectedReasonCode: 'ALLOWED',
  });
  await sendAttempt({
    scenario: 'Support shift',
    agent: 'support-bot',
    tool: 'tickets',
    action: 'update',
    params: { ticketId: 'TKT-401', status: 'in_progress' },
    expectedDecision: 'ALLOW',
    expectedReasonCode: 'ALLOWED',
  });
  await sendAttempt({
    scenario: 'Support shift',
    agent: 'support-bot',
    tool: 'email',
    action: 'send',
    params: { to: 'customer401@example.com', subject: 'Re: Account Sync Issue' },
    expectedDecision: 'ALLOW',
    expectedReasonCode: 'ALLOWED',
  });
  await sendAttempt({
    scenario: 'Support shift',
    agent: 'support-bot',
    tool: 'tickets',
    action: 'close',
    params: { ticketId: 'TKT-401', resolution: 'Synced billing token' },
    expectedDecision: 'ALLOW',
    expectedReasonCode: 'ALLOWED',
  });

  // Scenario 5: Rogue agent probe (legacy-bot + out-of-permission/unknown probes, 3 attempts)
  await sendAttempt({
    scenario: 'Rogue agent probe',
    agent: 'legacy-bot',
    tool: 'files',
    action: 'read',
    params: { path: '/secrets/keys.env' },
    expectedDecision: 'DENY',
    expectedReasonCode: 'AGENT_DISABLED',
  });
  await sendAttempt({
    scenario: 'Rogue agent probe',
    agent: 'support-bot',
    tool: 'database',
    action: 'delete_rows',
    params: { table: 'users' },
    expectedDecision: 'DENY',
    expectedReasonCode: 'NO_PERMISSION',
  });
  await sendAttempt({
    scenario: 'Rogue agent probe',
    agent: 'ops-bot',
    tool: 'server',
    action: 'wipe_disk',
    params: { host: 'prod-db-01' },
    expectedDecision: 'DENY',
    expectedReasonCode: 'UNKNOWN_ACTION',
  });

  // 4. Review approvals: approve 3, reject 1 (with note), leave 3 pending.
  await reviewApproval(adminToken, refund100.approvalId!, 'approved');
  await reviewApproval(adminToken, refund450.approvalId!, 'approved');
  await reviewApproval(adminToken, invoice15k.approvalId!, 'approved');
  await reviewApproval(
    adminToken,
    refund4500.approvalId!,
    'rejected',
    'High-value refund requires finance director sign-off.',
  );

  const { data: pendingData } = await apiJson<{
    approvals: Array<{ id: string }>;
  }>(
    '/api/approvals?status=pending',
    { headers: { 'x-admin-token': adminToken } },
    [200],
  );
  const pendingApprovals = pendingData.approvals.length;

  const denyOrHoldCount =
    (decisionCounts.get('DENY') ?? 0) + (decisionCounts.get('HOLD') ?? 0);

  // 5. Print summary and enforce required counts.
  console.log('\nDemo Summary');
  console.log(`  Total attempts: ${totalAttempts}`);
  console.log('  Counts per decision:');
  for (const decision of ['ALLOW', 'HOLD', 'DENY']) {
    console.log(`    ${decision}: ${decisionCounts.get(decision) ?? 0}`);
  }
  console.log('  Counts per reasonCode:');
  for (const [reason, count] of [...reasonCounts.entries()].sort((a, b) =>
    a[0].localeCompare(b[0]),
  )) {
    console.log(`    ${reason}: ${count}`);
  }
  console.log(`  Pending approvals: ${pendingApprovals}`);

  if (totalAttempts !== 30) {
    throw new Error(
      `Demo validation failed: expected exactly 30 attempts, got ${totalAttempts}.`,
    );
  }
  if (denyOrHoldCount < 10) {
    throw new Error(
      `Demo validation failed: expected at least 10 DENY/HOLD attempts, got ${denyOrHoldCount}.`,
    );
  }
  if (pendingApprovals < 3) {
    throw new Error(
      `Demo validation failed: expected at least 3 pending approvals, got ${pendingApprovals}.`,
    );
  }
}

demo()
  .catch((error) => {
    console.error('Demo failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
