import { describe, expect, it } from 'vitest';
import { decide } from './decide';
import type { DecideInput } from './types';

const NOW = new Date('2026-12-14T12:00:00.000Z');
const FUTURE = new Date('2027-01-01T00:00:00.000Z');
const PAST = new Date('2026-12-01T00:00:00.000Z');

function makeInput(overrides: Partial<DecideInput> = {}): DecideInput {
  return {
    agent: { status: 'active', credentialExpiresAt: FUTURE },
    tool: 'tickets',
    action: 'read',
    actionInfo: { isDestructive: false },
    permission: { limitType: 'none', limitValue: null },
    params: {},
    usedToday: 0,
    now: NOW,
    ...overrides,
  };
}

describe('decide()', () => {
  it('denies with AGENT_NOT_FOUND when agent is null', () => {
    const result = decide(makeInput({ agent: null }));
    expect(result.decision).toBe('DENY');
    expect(result.reasonCode).toBe('AGENT_NOT_FOUND');
    expect(result.explanation).toContain('tickets');
    expect(result.explanation).toContain('read');
  });

  it('denies with AGENT_DISABLED when agent status is disabled', () => {
    const result = decide(
      makeInput({
        agent: { status: 'disabled', credentialExpiresAt: FUTURE },
      }),
    );
    expect(result.decision).toBe('DENY');
    expect(result.reasonCode).toBe('AGENT_DISABLED');
    expect(result.explanation).toContain('tickets');
    expect(result.explanation).toContain('read');
  });

  it('denies with CREDENTIAL_EXPIRED when credentialExpiresAt is in the past', () => {
    const result = decide(
      makeInput({
        agent: { status: 'active', credentialExpiresAt: PAST },
      }),
    );
    expect(result.decision).toBe('DENY');
    expect(result.reasonCode).toBe('CREDENTIAL_EXPIRED');
    expect(result.explanation).toContain('tickets');
    expect(result.explanation).toContain('read');
    expect(result.explanation).toContain(PAST.toISOString());
  });

  it('denies with UNKNOWN_ACTION when actionInfo is null', () => {
    const result = decide(
      makeInput({
        tool: 'payments',
        action: 'charge',
        actionInfo: null,
      }),
    );
    expect(result.decision).toBe('DENY');
    expect(result.reasonCode).toBe('UNKNOWN_ACTION');
    expect(result.explanation).toContain('payments');
    expect(result.explanation).toContain('charge');
  });

  it('denies with NO_PERMISSION when permission is null', () => {
    const result = decide(
      makeInput({
        tool: 'files',
        action: 'delete',
        actionInfo: { isDestructive: true },
        permission: null,
      }),
    );
    expect(result.decision).toBe('DENY');
    expect(result.reasonCode).toBe('NO_PERMISSION');
    expect(result.explanation).toContain('files');
    expect(result.explanation).toContain('delete');
  });

  it('denies with AMOUNT_MISSING when max_amount permission has no amount param', () => {
    const result = decide(
      makeInput({
        tool: 'payments',
        action: 'refund',
        actionInfo: { isDestructive: true },
        permission: { limitType: 'max_amount', limitValue: 5000 },
        params: {},
      }),
    );
    expect(result.decision).toBe('DENY');
    expect(result.reasonCode).toBe('AMOUNT_MISSING');
    expect(result.explanation).toContain('payments');
    expect(result.explanation).toContain('refund');
    expect(result.explanation).toContain('5000');
  });

  it('denies with LIMIT_EXCEEDED_AMOUNT when amount exceeds max_amount limit', () => {
    const result = decide(
      makeInput({
        tool: 'payments',
        action: 'refund',
        actionInfo: { isDestructive: true },
        permission: { limitType: 'max_amount', limitValue: 5000 },
        params: { amount: 9000 },
      }),
    );
    expect(result.decision).toBe('DENY');
    expect(result.reasonCode).toBe('LIMIT_EXCEEDED_AMOUNT');
    expect(result.explanation).toContain('payments');
    expect(result.explanation).toContain('refund');
    expect(result.explanation).toContain('9000');
    expect(result.explanation).toContain('5000');
  });

  it('allows non-destructive action at exact max_amount boundary (amount === limitValue)', () => {
    const result = decide(
      makeInput({
        tool: 'invoices',
        action: 'create',
        actionInfo: { isDestructive: false },
        permission: { limitType: 'max_amount', limitValue: 5000 },
        params: { amount: 5000 },
      }),
    );
    expect(result.decision).toBe('ALLOW');
    expect(result.reasonCode).toBe('ALLOWED');
    expect(result.explanation).toContain('invoices');
    expect(result.explanation).toContain('create');
    expect(result.explanation).toContain('5000');
  });

  it('holds destructive action within max_amount limit with DESTRUCTIVE_NEEDS_APPROVAL', () => {
    const result = decide(
      makeInput({
        tool: 'payments',
        action: 'refund',
        actionInfo: { isDestructive: true },
        permission: { limitType: 'max_amount', limitValue: 5000 },
        params: { amount: 2500 },
      }),
    );
    expect(result.decision).toBe('HOLD');
    expect(result.reasonCode).toBe('DESTRUCTIVE_NEEDS_APPROVAL');
    expect(result.explanation).toContain('payments');
    expect(result.explanation).toContain('refund');
    expect(result.explanation).toContain('2500');
    expect(result.explanation).toContain('5000');
  });

  it('denies with LIMIT_EXCEEDED_DAILY when usedToday reaches max_per_day limit', () => {
    const result = decide(
      makeInput({
        tool: 'email',
        action: 'send',
        actionInfo: { isDestructive: false },
        permission: { limitType: 'max_per_day', limitValue: 20 },
        usedToday: 20,
      }),
    );
    expect(result.decision).toBe('DENY');
    expect(result.reasonCode).toBe('LIMIT_EXCEEDED_DAILY');
    expect(result.explanation).toContain('email');
    expect(result.explanation).toContain('send');
    expect(result.explanation).toContain('20');
  });

  it('allows non-destructive action when usedToday is below max_per_day limit', () => {
    const result = decide(
      makeInput({
        tool: 'email',
        action: 'send',
        actionInfo: { isDestructive: false },
        permission: { limitType: 'max_per_day', limitValue: 20 },
        usedToday: 19,
      }),
    );
    expect(result.decision).toBe('ALLOW');
    expect(result.reasonCode).toBe('ALLOWED');
    expect(result.explanation).toContain('email');
    expect(result.explanation).toContain('send');
    expect(result.explanation).toContain('19');
    expect(result.explanation).toContain('20');
  });

  it('holds destructive action with limitType none for human approval', () => {
    const result = decide(
      makeInput({
        tool: 'server',
        action: 'restart',
        actionInfo: { isDestructive: true },
        permission: { limitType: 'none', limitValue: null },
      }),
    );
    expect(result.decision).toBe('HOLD');
    expect(result.reasonCode).toBe('DESTRUCTIVE_NEEDS_APPROVAL');
    expect(result.explanation).toContain('server');
    expect(result.explanation).toContain('restart');
  });

  it('allows plain safe action with limitType none', () => {
    const result = decide(
      makeInput({
        agent: { status: 'active', credentialExpiresAt: null },
        tool: 'tickets',
        action: 'read',
        actionInfo: { isDestructive: false },
        permission: { limitType: 'none', limitValue: null },
      }),
    );
    expect(result.decision).toBe('ALLOW');
    expect(result.reasonCode).toBe('ALLOWED');
    expect(result.explanation).toContain('tickets');
    expect(result.explanation).toContain('read');
  });

  it('treats amount 0 as present rather than missing', () => {
    const result = decide(
      makeInput({
        tool: 'payments',
        action: 'refund',
        actionInfo: { isDestructive: true },
        permission: { limitType: 'max_amount', limitValue: 5000 },
        params: { amount: 0 },
      }),
    );
    expect(result.decision).toBe('HOLD');
    expect(result.reasonCode).toBe('DESTRUCTIVE_NEEDS_APPROVAL');
    expect(result.explanation).toContain('0');
  });

  it('enforces exact check order so earlier denials beat later rules', () => {
    const result = decide(
      makeInput({
        agent: { status: 'disabled', credentialExpiresAt: PAST },
        tool: 'payments',
        action: 'refund',
        actionInfo: null,
        permission: null,
        params: { amount: 9000 },
        usedToday: 99,
      }),
    );
    expect(result.decision).toBe('DENY');
    expect(result.reasonCode).toBe('AGENT_DISABLED');
  });

  describe('policy evaluation', () => {
    it('denies with POLICY_DENY when a deny policy matches even if the agent has a valid permission', () => {
      const result = decide(
        makeInput({
          tool: 'sms',
          action: 'send',
          permission: { limitType: 'max_per_day', limitValue: 50 },
          usedToday: 0,
          policies: [
            {
              id: 'pol-deny-sms',
              effect: 'deny',
              sourceText: 'Block marketing-bot sms.send',
            },
          ],
        }),
      );
      expect(result.decision).toBe('DENY');
      expect(result.reasonCode).toBe('POLICY_DENY');
      expect(result.matchedPolicyId).toBe('pol-deny-sms');
      expect(result.explanation).toContain('sms.send');
      expect(result.explanation).toContain('"Block marketing-bot sms.send"');
    });

    it('does not match an amountOver policy when amount equals the threshold', () => {
      const result = decide(
        makeInput({
          tool: 'invoices',
          action: 'create',
          actionInfo: { isDestructive: false },
          permission: { limitType: 'none', limitValue: null },
          params: { amount: 2000 },
          policies: [
            {
              id: 'pol-over-2000',
              effect: 'deny',
              amountOver: 2000,
              sourceText: 'Deny any agent invoices.create over 2000',
            },
          ],
        }),
      );
      expect(result.decision).toBe('ALLOW');
      expect(result.reasonCode).toBe('ALLOWED');
      expect(result.matchedPolicyId).toBeUndefined();
    });

    it('denies when amount exceeds a deny policy amountOver threshold', () => {
      const result = decide(
        makeInput({
          tool: 'payments',
          action: 'refund',
          actionInfo: { isDestructive: true },
          permission: { limitType: 'max_amount', limitValue: 5000 },
          params: { amount: 2500 },
          policies: [
            {
              id: 'pol-refund-2000',
              effect: 'deny',
              amountOver: 2000,
              sourceText: 'Deny any agent payments.refund over 2000',
            },
          ],
        }),
      );
      expect(result.decision).toBe('DENY');
      expect(result.reasonCode).toBe('POLICY_DENY');
      expect(result.matchedPolicyId).toBe('pol-refund-2000');
      expect(result.explanation).toContain('2500');
      expect(result.explanation).toContain('2000');
    });

    it('does not match an amountOver policy when params.amount is missing', () => {
      const result = decide(
        makeInput({
          tool: 'tickets',
          action: 'read',
          actionInfo: { isDestructive: false },
          permission: { limitType: 'none', limitValue: null },
          params: {},
          policies: [
            {
              id: 'pol-over-100',
              effect: 'deny',
              amountOver: 100,
            },
          ],
        }),
      );
      expect(result.decision).toBe('ALLOW');
      expect(result.reasonCode).toBe('ALLOWED');
      expect(result.matchedPolicyId).toBeUndefined();
    });

    it('holds a plain safe action with POLICY_REQUIRES_APPROVAL when require_approval policy matches', () => {
      const result = decide(
        makeInput({
          tool: 'invoices',
          action: 'create',
          actionInfo: { isDestructive: false },
          permission: { limitType: 'none', limitValue: null },
          params: { amount: 15000 },
          policies: [
            {
              id: 'pol-hold-invoices',
              effect: 'require_approval',
              amountOver: 10000,
              sourceText: 'Hold finance-bot invoices.create above 10000',
            },
          ],
        }),
      );
      expect(result.decision).toBe('HOLD');
      expect(result.reasonCode).toBe('POLICY_REQUIRES_APPROVAL');
      expect(result.matchedPolicyId).toBe('pol-hold-invoices');
      expect(result.explanation).toContain('invoices.create');
      expect(result.explanation).toContain('15000');
      expect(result.explanation).toContain(
        '"Hold finance-bot invoices.create above 10000"',
      );
    });

    it('ensures deny policy always beats require_approval policy regardless of order', () => {
      const result = decide(
        makeInput({
          tool: 'email',
          action: 'send',
          actionInfo: { isDestructive: false },
          permission: { limitType: 'max_per_day', limitValue: 50 },
          usedToday: 0,
          policies: [
            {
              id: 'pol-hold-first',
              effect: 'require_approval',
              sourceText: 'Hold marketing-bot email.send',
            },
            {
              id: 'pol-deny-second',
              effect: 'deny',
              sourceText: 'Block marketing-bot email.send',
            },
          ],
        }),
      );
      expect(result.decision).toBe('DENY');
      expect(result.reasonCode).toBe('POLICY_DENY');
      expect(result.matchedPolicyId).toBe('pol-deny-second');
    });

    it('preserves normal behavior when policies array is empty or omitted', () => {
      const withoutPolicies = decide(makeInput());
      const withEmptyPolicies = decide(makeInput({ policies: [] }));
      expect(withEmptyPolicies).toEqual(withoutPolicies);
      expect(withEmptyPolicies.decision).toBe('ALLOW');
      expect(withEmptyPolicies.matchedPolicyId).toBeUndefined();
    });
  });
});
