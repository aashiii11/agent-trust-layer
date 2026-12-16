import 'dotenv/config';
import { db, pool } from './index';
import {
  actionAttempts,
  approvals,
  credentialEvents,
  policies,
  sessions,
} from './schema';

/**
 * DEV/DEMO RESET ONLY.
 * This is the ONLY file in the repository permitted to delete rows from the
 * append-only `action_attempts` and `credential_events` tables, and it must
 * NEVER be imported by the Next.js application runtime.
 */
async function reset() {
  if (!process.argv.includes('--yes')) {
    console.error(
      'Refusing to reset database without --yes flag. Run: npm run reset',
    );
    process.exitCode = 1;
    return;
  }

  const deleted = await db.transaction(async (tx) => {
    // Delete credential_events first, then approvals -> action_attempts -> sessions -> policies.
    const removedCredentialEvents = await tx
      .delete(credentialEvents)
      .returning({ id: credentialEvents.id });
    const removedApprovals = await tx
      .delete(approvals)
      .returning({ id: approvals.id });
    const removedAttempts = await tx
      .delete(actionAttempts)
      .returning({ id: actionAttempts.id });
    const removedSessions = await tx
      .delete(sessions)
      .returning({ id: sessions.id });
    const removedPolicies = await tx
      .delete(policies)
      .returning({ id: policies.id });

    return {
      credentialEvents: removedCredentialEvents.length,
      approvals: removedApprovals.length,
      actionAttempts: removedAttempts.length,
      sessions: removedSessions.length,
      policies: removedPolicies.length,
    };
  });

  console.log('Dev/demo reset complete (rows deleted):', deleted);
}

reset()
  .catch((error) => {
    console.error('Reset failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
