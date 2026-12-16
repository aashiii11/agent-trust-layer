import type {
  CompiledPolicyEffect,
  CompiledPolicyRule,
  CompilePolicyResult,
} from './types';

const MAX_POLICY_LENGTH = 300;

const EXAMPLE_LIST =
  'Valid examples: "Deny any agent payments.refund over 2000", "Block marketing-bot sms.send".';

const PREFIX_EFFECTS: Array<{ prefix: string; effect: CompiledPolicyEffect }> = [
  { prefix: 'require approval for ', effect: 'require_approval' },
  { prefix: 'needs approval for ', effect: 'require_approval' },
  { prefix: 'require approval ', effect: 'require_approval' },
  { prefix: 'needs approval ', effect: 'require_approval' },
  { prefix: 'never allow ', effect: 'deny' },
  { prefix: 'never let ', effect: 'deny' },
  { prefix: 'deny ', effect: 'deny' },
  { prefix: 'block ', effect: 'deny' },
  { prefix: 'hold ', effect: 'require_approval' },
];

const IDENTIFIER_REGEX = /^[a-z0-9][a-z0-9_-]*$/;

function fail(reason: string): CompilePolicyResult {
  return {
    ok: false,
    error: `${reason} ${EXAMPLE_LIST}`,
  };
}

export function compilePolicy(text: string): CompilePolicyResult {
  if (typeof text !== 'string') {
    return fail('Policy text must be a string.');
  }

  const trimmed = text.trim();
  if (trimmed.length === 0) {
    return fail('Policy text cannot be empty.');
  }

  if (trimmed.length > MAX_POLICY_LENGTH) {
    return fail(
      `Policy text must be at most ${MAX_POLICY_LENGTH} characters (got ${trimmed.length}).`,
    );
  }

  const normalized = trimmed.replace(/\s+/g, ' ').toLowerCase();

  let effect: CompiledPolicyEffect | null = null;
  let remainder = normalized;

  for (const candidate of PREFIX_EFFECTS) {
    if (normalized.startsWith(candidate.prefix)) {
      effect = candidate.effect;
      remainder = normalized.slice(candidate.prefix.length).trim();
      break;
    }
  }

  if (effect === null && remainder.endsWith(' needs approval')) {
    effect = 'require_approval';
    remainder = remainder.slice(0, -' needs approval'.length).trim();
  }

  if (effect === null) {
    return fail(
      'Policy must start with a recognized action (such as "Deny", "Block", "Never allow", "Never let", "Require approval for", "Hold", or "Needs approval").',
    );
  }

  let agent: string | '*' | null = null;
  if (remainder.startsWith('any agent ')) {
    agent = '*';
    remainder = remainder.slice('any agent '.length).trim();
  } else if (remainder.startsWith('all agents ')) {
    agent = '*';
    remainder = remainder.slice('all agents '.length).trim();
  } else {
    const spaceIdx = remainder.indexOf(' ');
    if (spaceIdx === -1) {
      return fail('Policy must specify an agent and a tool.action target.');
    }
    const agentToken = remainder.slice(0, spaceIdx);
    if (!IDENTIFIER_REGEX.test(agentToken)) {
      return fail(`Invalid agent name "${agentToken}".`);
    }
    agent = agentToken;
    remainder = remainder.slice(spaceIdx + 1).trim();
  }

  if (remainder.startsWith('to use ')) {
    remainder = remainder.slice('to use '.length).trim();
  } else if (remainder.startsWith('use ')) {
    remainder = remainder.slice('use '.length).trim();
  }

  const parts = remainder.split(' ');
  const targetToken = parts[0];
  if (!targetToken) {
    return fail('Policy must specify a tool.action target.');
  }

  const dotParts = targetToken.split('.');
  if (dotParts.length !== 2) {
    return fail(
      `Target "${targetToken}" must be in the form tool.action or tool.*.`,
    );
  }

  const [tool, action] = dotParts;
  if (!IDENTIFIER_REGEX.test(tool)) {
    return fail(`Invalid tool name "${tool}".`);
  }
  if (action !== '*' && !IDENTIFIER_REGEX.test(action)) {
    return fail(`Invalid action name "${action}".`);
  }

  const tail = parts.slice(1);
  let amountOver: number | undefined;

  if (tail.length === 0) {
    // No condition
  } else if (
    tail.length === 2 &&
    (tail[0] === 'over' || tail[0] === 'above')
  ) {
    if (!/^\d+(?:\.\d+)?$/.test(tail[1])) {
      return fail(`Invalid threshold "${tail[1]}" after "${tail[0]}".`);
    }
    const parsed = Number(tail[1]);
    if (!Number.isFinite(parsed)) {
      return fail(`Threshold "${tail[1]}" is not a finite number.`);
    }
    amountOver = parsed;
  } else {
    return fail(`Unrecognized trailing clause "${tail.join(' ')}".`);
  }

  const rule: CompiledPolicyRule = {
    effect,
    agent,
    tool,
    action,
    ...(amountOver !== undefined ? { amountOver } : {}),
  };

  return { ok: true, rule };
}
