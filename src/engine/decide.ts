import type { DecideInput, DecisionResult } from './types';

export function decide(input: DecideInput): DecisionResult {
  const { agent, tool, action, actionInfo, permission, params, usedToday, now } =
    input;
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
