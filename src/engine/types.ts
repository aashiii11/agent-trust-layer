export type Decision = 'ALLOW' | 'DENY' | 'HOLD';

export type ReasonCode =
  | 'AGENT_NOT_FOUND'
  | 'AGENT_DISABLED'
  | 'CREDENTIAL_EXPIRED'
  | 'UNKNOWN_ACTION'
  | 'NO_PERMISSION'
  | 'AMOUNT_MISSING'
  | 'LIMIT_EXCEEDED_AMOUNT'
  | 'LIMIT_EXCEEDED_DAILY'
  | 'DESTRUCTIVE_NEEDS_APPROVAL'
  | 'ALLOWED';

export interface DecisionResult {
  decision: Decision;
  reasonCode: ReasonCode;
  explanation: string;
}

export type AgentStatus = 'active' | 'disabled';
export type LimitType = 'none' | 'max_amount' | 'max_per_day';

export interface DecideInput {
  agent: {
    status: AgentStatus;
    credentialExpiresAt: Date | null;
  } | null;
  tool: string;
  action: string;
  actionInfo: {
    isDestructive: boolean;
  } | null; // null = action does not exist
  permission: {
    limitType: LimitType;
    limitValue: number | null;
  } | null;
  params: {
    amount?: number;
    [key: string]: unknown;
  };
  usedToday: number;
  now: Date;
}
