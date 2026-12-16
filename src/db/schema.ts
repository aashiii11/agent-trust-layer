import {
  boolean,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';

export const agentStatusEnum = pgEnum('agent_status', ['active', 'disabled']);

export const limitTypeEnum = pgEnum('limit_type', [
  'none',
  'max_amount',
  'max_per_day',
]);

export const policyEffectEnum = pgEnum('policy_effect', [
  'allow',
  'deny',
  'require_approval',
]);

export const attemptDecisionEnum = pgEnum('attempt_decision', [
  'ALLOW',
  'DENY',
  'HOLD',
]);

export const approvalStatusEnum = pgEnum('approval_status', [
  'pending',
  'approved',
  'rejected',
]);

export const credentialEventTypeEnum = pgEnum('credential_event_type', [
  'rotated',
  'expiry_set',
]);

export const agents = pgTable('agents', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull().unique(),
  owner: text('owner').notNull(),
  description: text('description').notNull(),
  apiKeyHash: text('api_key_hash').notNull().unique(),
  status: agentStatusEnum('status').notNull().default('active'),
  credentialExpiresAt: timestamp('credential_expires_at', {
    withTimezone: true,
  }),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const tools = pgTable('tools', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull().unique(),
  description: text('description').notNull(),
});

export const toolActions = pgTable(
  'tool_actions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    toolId: uuid('tool_id')
      .notNull()
      .references(() => tools.id, { onDelete: 'cascade' }),
    action: text('action').notNull(),
    isDestructive: boolean('is_destructive').notNull().default(false),
  },
  (table) => [
    unique('tool_actions_tool_id_action_unique').on(table.toolId, table.action),
  ],
);

export const permissions = pgTable('permissions', {
  id: uuid('id').defaultRandom().primaryKey(),
  agentId: uuid('agent_id')
    .notNull()
    .references(() => agents.id, { onDelete: 'cascade' }),
  toolId: uuid('tool_id')
    .notNull()
    .references(() => tools.id, { onDelete: 'cascade' }),
  action: text('action').notNull(),
  limitType: limitTypeEnum('limit_type').notNull().default('none'),
  limitValue: integer('limit_value'),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const policies = pgTable('policies', {
  id: uuid('id').defaultRandom().primaryKey(),
  sourceText: text('source_text').notNull(),
  compiledRule: jsonb('compiled_rule').notNull(),
  effect: policyEffectEnum('effect').notNull(),
  enabled: boolean('enabled').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const sessions = pgTable('sessions', {
  id: uuid('id').defaultRandom().primaryKey(),
  agentId: uuid('agent_id')
    .notNull()
    .references(() => agents.id, { onDelete: 'cascade' }),
  label: text('label').notNull(),
  startedAt: timestamp('started_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
});

/**
 * Append-only audit log of evaluated agent tool-action attempts.
 * Never issue UPDATE or DELETE queries against this table.
 */
export const actionAttempts = pgTable('action_attempts', {
  id: uuid('id').defaultRandom().primaryKey(),
  sessionId: uuid('session_id')
    .notNull()
    .references(() => sessions.id, { onDelete: 'restrict' }),
  agentId: uuid('agent_id')
    .notNull()
    .references(() => agents.id, { onDelete: 'restrict' }),
  tool: text('tool').notNull(),
  action: text('action').notNull(),
  params: jsonb('params').notNull(),
  decision: attemptDecisionEnum('decision').notNull(),
  reasonCode: text('reason_code').notNull(),
  explanation: text('explanation').notNull(),
  matchedPolicyId: uuid('matched_policy_id').references(() => policies.id, {
    onDelete: 'set null',
  }),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const approvals = pgTable('approvals', {
  id: uuid('id').defaultRandom().primaryKey(),
  attemptId: uuid('attempt_id')
    .notNull()
    .unique()
    .references(() => actionAttempts.id, { onDelete: 'restrict' }),
  status: approvalStatusEnum('status').notNull().default('pending'),
  reviewedBy: text('reviewed_by'),
  reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
  note: text('note'),
});

/**
 * Append-only audit log of agent credential rotations and expiry updates.
 * Never issue UPDATE or DELETE queries against this table (except dev/demo reset).
 */
export const credentialEvents = pgTable('credential_events', {
  id: uuid('id').defaultRandom().primaryKey(),
  agentId: uuid('agent_id')
    .notNull()
    .references(() => agents.id, { onDelete: 'restrict' }),
  eventType: credentialEventTypeEnum('event_type').notNull(),
  previousExpiresAt: timestamp('previous_expires_at', {
    withTimezone: true,
  }),
  newExpiresAt: timestamp('new_expires_at', { withTimezone: true }),
  note: text('note'),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
});
