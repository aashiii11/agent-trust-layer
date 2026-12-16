import { describe, expect, it } from 'vitest';
import { compilePolicy } from './policy';

describe('compilePolicy()', () => {
  it('compiles "Deny any agent payments.refund over 2000"', () => {
    expect(compilePolicy('Deny any agent payments.refund over 2000')).toEqual({
      ok: true,
      rule: {
        effect: 'deny',
        agent: '*',
        tool: 'payments',
        action: 'refund',
        amountOver: 2000,
      },
    });
  });

  it('compiles "Block marketing-bot sms.send"', () => {
    expect(compilePolicy('Block marketing-bot sms.send')).toEqual({
      ok: true,
      rule: {
        effect: 'deny',
        agent: 'marketing-bot',
        tool: 'sms',
        action: 'send',
      },
    });
  });

  it('compiles "Require approval for any agent server.restart"', () => {
    expect(
      compilePolicy('Require approval for any agent server.restart'),
    ).toEqual({
      ok: true,
      rule: {
        effect: 'require_approval',
        agent: '*',
        tool: 'server',
        action: 'restart',
      },
    });
  });

  it('compiles "Hold finance-bot invoices.create above 10000"', () => {
    expect(
      compilePolicy('Hold finance-bot invoices.create above 10000'),
    ).toEqual({
      ok: true,
      rule: {
        effect: 'require_approval',
        agent: 'finance-bot',
        tool: 'invoices',
        action: 'create',
        amountOver: 10000,
      },
    });
  });

  it('compiles tool.* wildcard form in "Never let support-bot use files.*"', () => {
    expect(compilePolicy('Never let support-bot use files.*')).toEqual({
      ok: true,
      rule: {
        effect: 'deny',
        agent: 'support-bot',
        tool: 'files',
        action: '*',
      },
    });
  });

  it('ignores extra spaces and mixed case and supports "all agents" and "never allow"', () => {
    expect(
      compilePolicy('  NEVER   ALLOW   All   Agents   database.delete_rows  '),
    ).toEqual({
      ok: true,
      rule: {
        effect: 'deny',
        agent: '*',
        tool: 'database',
        action: 'delete_rows',
      },
    });
  });

  it('supports "needs approval" and decimal number parsing', () => {
    expect(
      compilePolicy('Needs approval finance-bot payments.refund over 150.75'),
    ).toEqual({
      ok: true,
      rule: {
        effect: 'require_approval',
        agent: 'finance-bot',
        tool: 'payments',
        action: 'refund',
        amountOver: 150.75,
      },
    });
  });

  it('supports trailing "needs approval" phrasing', () => {
    expect(
      compilePolicy('finance-bot payments.refund above 500 needs approval'),
    ).toEqual({
      ok: true,
      rule: {
        effect: 'require_approval',
        agent: 'finance-bot',
        tool: 'payments',
        action: 'refund',
        amountOver: 500,
      },
    });
  });

  it('rejects empty or whitespace-only text with helpful examples', () => {
    const result = compilePolicy('   ');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain('Deny any agent payments.refund over 2000');
      expect(result.error).toContain('Block marketing-bot sms.send');
    }
  });

  it('rejects policy text longer than 300 characters', () => {
    const tooLong = `Block marketing-bot sms.send ${'x'.repeat(300)}`;
    const result = compilePolicy(tooLong);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain('300');
    }
  });

  it('rejects unknown phrasing and lists 2 valid examples', () => {
    const result = compilePolicy('Please stop sending refunds randomly');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain('Deny any agent payments.refund over 2000');
      expect(result.error).toContain('Block marketing-bot sms.send');
    }
  });

  it('rejects non-numeric or negative thresholds after over/above', () => {
    const nonNumeric = compilePolicy(
      'Deny any agent payments.refund over two_thousand',
    );
    expect(nonNumeric.ok).toBe(false);

    const negative = compilePolicy('Deny any agent payments.refund over -100');
    expect(negative.ok).toBe(false);
  });
});
