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
