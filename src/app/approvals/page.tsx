import { ApprovalsClient } from '../../components/ApprovalsClient';

export default function ApprovalsPage() {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-900">
          Approvals
        </h1>
        <p className="mt-1 text-sm text-zinc-600">
          Human-in-the-loop inbox for held destructive and policy-gated agent
          requests.
        </p>
      </div>
      <ApprovalsClient />
    </div>
  );
}
