import { describe, expect, it } from 'vitest';
import { compilePolicy } from './policy';
import { POLICY_TEMPLATES } from './policy-templates';

describe('POLICY_TEMPLATES', () => {
  it('defines three non-empty templates with unique ids', () => {
    expect(POLICY_TEMPLATES).toHaveLength(3);
    const ids = POLICY_TEMPLATES.map((t) => t.id);
    expect(new Set(ids).size).toBe(POLICY_TEMPLATES.length);

    for (const template of POLICY_TEMPLATES) {
      expect(template.name.trim().length).toBeGreaterThan(0);
      expect(template.description.trim().length).toBeGreaterThan(0);
      expect(template.policies.length).toBeGreaterThan(0);
    }
  });

  it('compiles every sentence in every template with compilePolicy()', () => {
    for (const template of POLICY_TEMPLATES) {
      for (const sentence of template.policies) {
        const result = compilePolicy(sentence);
        expect(
          result.ok,
          `Expected "${sentence}" in template "${template.id}" to compile`,
        ).toBe(true);
      }
    }
  });
});
