export interface PolicyTemplate {
  id: string;
  name: string;
  description: string;
  policies: string[];
}

export const POLICY_TEMPLATES: PolicyTemplate[] = [
  {
    id: 'finance',
    name: 'Finance Guardrails',
    description:
      'Caps refunds at 2000 and enforces human approval on refunds and large invoices.',
    policies: [
      'Deny any agent payments.refund over 2000',
      'Require approval for any agent invoices.create above 10000',
      'Require approval for any agent payments.refund',
    ],
  },
  {
    id: 'messaging',
    name: 'Messaging Safeguards',
    description:
      'Requires human approval for outbound email/SMS and blocks support-bot from SMS.',
    policies: [
      'Require approval for any agent email.send',
      'Require approval for any agent sms.send',
      'Never let support-bot use sms.*',
    ],
  },
  {
    id: 'files',
    name: 'File Protection',
    description:
      'Blocks file deletion, gates file writes on approval, and locks down support-bot file access.',
    policies: [
      'Deny any agent files.delete',
      'Require approval for any agent files.write',
      'Block support-bot files.*',
    ],
  },
];

export function findPolicyTemplate(id: string): PolicyTemplate | undefined {
  return POLICY_TEMPLATES.find((template) => template.id === id);
}
