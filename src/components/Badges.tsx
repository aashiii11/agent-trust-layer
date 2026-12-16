export function DecisionBadge({
  decision,
}: {
  decision: 'ALLOW' | 'HOLD' | 'DENY' | string;
}) {
  const styles =
    decision === 'ALLOW'
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
      : decision === 'HOLD'
        ? 'bg-amber-50 text-amber-800 border-amber-200'
        : 'bg-red-50 text-red-700 border-red-200';

  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold tracking-wide ${styles}`}
    >
      {decision}
    </span>
  );
}

export function StatusBadge({
  status,
}: {
  status: 'active' | 'disabled' | 'pending' | 'approved' | 'rejected' | string;
}) {
  const styles =
    status === 'active' || status === 'approved'
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
      : status === 'pending'
        ? 'bg-amber-50 text-amber-800 border-amber-200'
        : 'bg-red-50 text-red-700 border-red-200';

  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${styles}`}
    >
      {status}
    </span>
  );
}

export function EffectBadge({
  effect,
}: {
  effect: 'allow' | 'deny' | 'require_approval' | string;
}) {
  const styles =
    effect === 'allow'
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
      : effect === 'require_approval'
        ? 'bg-amber-50 text-amber-800 border-amber-200'
        : 'bg-red-50 text-red-700 border-red-200';

  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${styles}`}
    >
      {effect}
    </span>
  );
}

export function CredentialStatusBadge({
  expiresAt,
  nowMs,
}: {
  expiresAt: Date | string | null | undefined;
  nowMs: number;
}) {
  if (!expiresAt) {
    return (
      <span className="inline-flex items-center rounded-full border border-zinc-200 bg-zinc-100 px-2.5 py-0.5 text-xs font-medium text-zinc-700">
        no expiry
      </span>
    );
  }

  const expiryMs =
    typeof expiresAt === 'string'
      ? new Date(expiresAt).getTime()
      : expiresAt.getTime();

  if (expiryMs < nowMs) {
    return (
      <span className="inline-flex items-center rounded-full border border-red-200 bg-red-50 px-2.5 py-0.5 text-xs font-semibold text-red-700">
        EXPIRED
      </span>
    );
  }

  const days = Math.max(
    1,
    Math.ceil((expiryMs - nowMs) / (24 * 60 * 60 * 1000)),
  );
  const styles =
    days <= 7
      ? 'border-amber-200 bg-amber-50 text-amber-800'
      : 'border-emerald-200 bg-emerald-50 text-emerald-700';

  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${styles}`}
    >
      expires in {days} days
    </span>
  );
}

export function ApprovalOutcomeBadge({
  status,
  reviewedBy,
}: {
  status: 'pending' | 'approved' | 'rejected' | string | null | undefined;
  reviewedBy?: string | null;
}) {
  if (!status) {
    return <span className="text-zinc-400">-</span>;
  }

  const styles =
    status === 'approved'
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
      : status === 'rejected'
        ? 'bg-red-50 text-red-700 border-red-200'
        : 'bg-amber-50 text-amber-800 border-amber-200';

  const label =
    status !== 'pending' && reviewedBy ? `${status} (${reviewedBy})` : status;

  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${styles}`}
    >
      {label}
    </span>
  );
}
