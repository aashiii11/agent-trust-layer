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

export function formatElapsedDuration(
  later: Date | string,
  earlier: Date | string,
): string {
  const laterDate = typeof later === 'string' ? new Date(later) : later;
  const earlierDate = typeof earlier === 'string' ? new Date(earlier) : earlier;
  const diffMs = Math.max(0, laterDate.getTime() - earlierDate.getTime());

  if (diffMs < 1000) {
    return `+${diffMs}ms`;
  }
  const totalSeconds = Math.round(diffMs / 1000);
  if (totalSeconds < 60) {
    return `+${totalSeconds}s`;
  }
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return seconds > 0 ? `+${minutes}m ${seconds}s` : `+${minutes}m`;
}

export function formatFinalOutcome(
  decision: 'ALLOW' | 'DENY' | 'HOLD' | string,
  approvalStatus: 'pending' | 'approved' | 'rejected' | string | null | undefined,
  reviewedBy: string | null | undefined,
): string {
  if (decision === 'ALLOW') {
    return 'Allowed';
  }
  if (decision === 'DENY') {
    return 'Denied';
  }
  if (approvalStatus === 'approved') {
    return reviewedBy ? `Approved by ${reviewedBy}` : 'Approved';
  }
  if (approvalStatus === 'rejected') {
    return reviewedBy ? `Rejected by ${reviewedBy}` : 'Rejected';
  }
  return 'Waiting for human';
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
