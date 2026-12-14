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
});
