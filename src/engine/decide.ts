import type {
  DecideInput,
  DecisionResult,
  PolicyDecisionInput,
} from './types';

function policyMatchesAmount(
  policy: PolicyDecisionInput,
  amount: number | undefined,
): boolean {
  if (policy.amountOver === undefined) {
    return true;
  }
  return (
    typeof amount === 'number' &&
    Number.isFinite(amount) &&
    amount > policy.amountOver
  );
}

function formatPolicyQuote(
  policy: PolicyDecisionInput,
  target: string,
): string {
  if (policy.sourceText) {
    return `"${policy.sourceText}"`;
  }
  const threshold =
    policy.amountOver !== undefined ? ` over ${policy.amountOver}` : '';
  return `"${policy.effect} ${target}${threshold}"`;
}

export function decide(input: DecideInput): DecisionResult {
  const {
    agent,
    tool,
    action,
    actionInfo,
    permission,
    params,
    usedToday,
    now,
    policies = [],
  } = input;
  const target = `${tool}.${action}`;

  if (agent === null) {
    return {
      decision: 'DENY',
      reasonCode: 'AGENT_NOT_FOUND',
      explanation: `Action ${target} was denied because no matching agent was found.`,
    };
  }

  if (agent.status === 'disabled') {
    return {
      decision: 'DENY',
      reasonCode: 'AGENT_DISABLED',
      explanation: `Action ${target} was denied because this agent is disabled.`,
    };
  }

  if (
    agent.credentialExpiresAt !== null &&
    agent.credentialExpiresAt.getTime() < now.getTime()
  ) {
    return {
      decision: 'DENY',
      reasonCode: 'CREDENTIAL_EXPIRED',
      explanation: `Action ${target} was denied because the agent credential expired at ${agent.credentialExpiresAt.toISOString()} before ${now.toISOString()}.`,
    };
  }

  if (actionInfo === null) {
    return {
      decision: 'DENY',
      reasonCode: 'UNKNOWN_ACTION',
      explanation: `Action ${target} was denied because it is not a registered tool action.`,
    };
  }

  const matchedDeny = policies.find(
    (p) => p.effect === 'deny' && policyMatchesAmount(p, params.amount),
  );
  if (matchedDeny) {
    const quote = formatPolicyQuote(matchedDeny, target);
    const explanation =
      matchedDeny.amountOver !== undefined
        ? `Action ${target} with amount ${params.amount} was denied by policy ${quote} (threshold ${matchedDeny.amountOver}).`
        : `Action ${target} was denied by policy ${quote}.`;
    return {
      decision: 'DENY',
      reasonCode: 'POLICY_DENY',
      explanation,
      matchedPolicyId: matchedDeny.id,
    };
  }

  if (permission === null) {
    return {
      decision: 'DENY',
      reasonCode: 'NO_PERMISSION',
      explanation: `Action ${target} was denied because this agent has no permission for ${target}.`,
    };
  }

  if (permission.limitType === 'max_amount') {
    const amount = params.amount;
    const limitSuffix =
      permission.limitValue !== null ? ` of ${permission.limitValue}` : '';

    if (
      amount === undefined ||
      amount === null ||
      typeof amount !== 'number' ||
      !Number.isFinite(amount)
    ) {
      return {
        decision: 'DENY',
        reasonCode: 'AMOUNT_MISSING',
        explanation: `Action ${target} was denied because a numeric amount is required for this agent's max_amount limit${limitSuffix}.`,
      };
    }

    if (permission.limitValue !== null && amount > permission.limitValue) {
      return {
        decision: 'DENY',
        reasonCode: 'LIMIT_EXCEEDED_AMOUNT',
        explanation: `Action ${target} with amount ${amount} was denied because it exceeds this agent's limit of ${permission.limitValue}.`,
      };
    }
  }

  if (
    permission.limitType === 'max_per_day' &&
    permission.limitValue !== null &&
    usedToday >= permission.limitValue
  ) {
    return {
      decision: 'DENY',
      reasonCode: 'LIMIT_EXCEEDED_DAILY',
      explanation: `Action ${target} was denied because daily usage of ${usedToday} has reached this agent's limit of ${permission.limitValue}.`,
    };
  }

  const matchedHold = policies.find(
    (p) =>
      p.effect === 'require_approval' && policyMatchesAmount(p, params.amount),
  );
  if (matchedHold) {
    const quote = formatPolicyQuote(matchedHold, target);
    const explanation =
      matchedHold.amountOver !== undefined
        ? `Action ${target} with amount ${params.amount} was held for approval by policy ${quote} (threshold ${matchedHold.amountOver}).`
        : `Action ${target} was held for approval by policy ${quote}.`;
    return {
      decision: 'HOLD',
      reasonCode: 'POLICY_REQUIRES_APPROVAL',
      explanation,
      matchedPolicyId: matchedHold.id,
    };
  }

  if (actionInfo.isDestructive) {
    if (
      permission.limitType === 'max_amount' &&
      params.amount !== undefined &&
      permission.limitValue !== null
    ) {
      return {
        decision: 'HOLD',
        reasonCode: 'DESTRUCTIVE_NEEDS_APPROVAL',
        explanation: `Action ${target} with amount ${params.amount} (limit ${permission.limitValue}) requires human approval because it is destructive.`,
      };
    }

    if (
      permission.limitType === 'max_per_day' &&
      permission.limitValue !== null
    ) {
      return {
        decision: 'HOLD',
        reasonCode: 'DESTRUCTIVE_NEEDS_APPROVAL',
        explanation: `Action ${target} (${usedToday} of ${permission.limitValue} used today) requires human approval because it is destructive.`,
      };
    }

    return {
      decision: 'HOLD',
      reasonCode: 'DESTRUCTIVE_NEEDS_APPROVAL',
      explanation: `Action ${target} was held for human approval because it is marked destructive.`,
    };
  }

  if (
    permission.limitType === 'max_amount' &&
    params.amount !== undefined &&
    permission.limitValue !== null
  ) {
    return {
      decision: 'ALLOW',
      reasonCode: 'ALLOWED',
      explanation: `Action ${target} with amount ${params.amount} is allowed within this agent's limit of ${permission.limitValue}.`,
    };
  }

  if (
    permission.limitType === 'max_per_day' &&
    permission.limitValue !== null
  ) {
    return {
      decision: 'ALLOW',
      reasonCode: 'ALLOWED',
      explanation: `Action ${target} is allowed with ${usedToday} of ${permission.limitValue} daily uses consumed.`,
    };
  }

  return {
    decision: 'ALLOW',
    reasonCode: 'ALLOWED',
    explanation: `Action ${target} is allowed with no usage limit.`,
  };
}
