export function formatUtcDateTime(value: Date | string | null | undefined): string {
  if (!value) {
    return 'none';
  }
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) {
    return 'invalid date';
  }
  return date.toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
}

export function formatTimeOffset(
  current: Date | string,
  first: Date | string,
): string {
  const curDate = typeof current === 'string' ? new Date(current) : current;
  const firstDate = typeof first === 'string' ? new Date(first) : first;
  const diffMs = Math.max(0, curDate.getTime() - firstDate.getTime());

  if (diffMs < 1000) {
    return `+${diffMs}ms`;
  }
  const totalSeconds = diffMs / 1000;
  if (totalSeconds < 60) {
    return `+${totalSeconds.toFixed(1)}s`;
  }
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = Math.floor(totalSeconds % 60);
  return `+${minutes}m ${seconds}s`;
}

export function formatCompactParams(params: unknown): string {
  if (params === null || params === undefined) {
    return '{}';
  }
  try {
    return JSON.stringify(params);
  } catch {
    return '{}';
  }
}

export function formatReadableRule(rawRule: unknown): string {
  if (typeof rawRule !== 'object' || rawRule === null) {
    return String(rawRule);
  }
  const rule = rawRule as {
    effect?: string;
    agent?: string;
    tool?: string;
    action?: string;
    amountOver?: number;
  };
  const effectLabel =
    rule.effect === 'require_approval'
      ? 'Require approval'
      : rule.effect === 'deny'
        ? 'Deny'
        : (rule.effect ?? 'Rule');
  const agentLabel = rule.agent === '*' ? 'any agent' : (rule.agent ?? '?');
  const targetLabel = `${rule.tool ?? '?'}.${rule.action ?? '?'}`;
  const thresholdLabel =
    rule.amountOver !== undefined ? ` when amount > ${rule.amountOver}` : '';
  return `${effectLabel} for ${agentLabel} on ${targetLabel}${thresholdLabel}`;
}
