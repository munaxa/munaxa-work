/**
 * Push notification settings (munaxa-work ADR-0089): either fully configured or not selected.
 *
 * - `NOTIFICATIONS_PUSH_TRANSPORT=fcm` needs `FCM_SERVICE_ACCOUNT_JSON`, a Google service account
 *   key injected from the task's secret and never committed or logged.
 * - `log` writes every push into the application log and is refused in production.
 */
export interface PushSettings {
  readonly NODE_ENV: string;
  readonly NOTIFICATIONS_PUSH_TRANSPORT: 'none' | 'log' | 'fcm';
  readonly FCM_SERVICE_ACCOUNT_JSON?: string | undefined;
}

/** The three fields the push transport reads, with the same key test it makes. */
const validServiceAccount = (json: string | undefined): boolean => {
  if (json === undefined) return false;
  try {
    const value = JSON.parse(json) as Record<string, unknown>;
    return (
      typeof value['project_id'] === 'string' &&
      typeof value['client_email'] === 'string' &&
      typeof value['private_key'] === 'string' &&
      // The same test the transport makes, so a key it would refuse stops the boot instead of
      // switching push off without a word (security review of work#113, I-1).
      value['private_key'].includes('PRIVATE KEY')
    );
  } catch {
    return false;
  }
};

export const pushIssues = (environment: PushSettings): readonly string[] => {
  const issues: string[] = [];
  if (
    environment.NOTIFICATIONS_PUSH_TRANSPORT === 'fcm' &&
    !validServiceAccount(environment.FCM_SERVICE_ACCOUNT_JSON)
  ) {
    issues.push(
      'FCM_SERVICE_ACCOUNT_JSON: required when NOTIFICATIONS_PUSH_TRANSPORT=fcm, as a Google service account key (project_id, client_email, private_key).',
    );
  }
  if (environment.NODE_ENV === 'production' && environment.NOTIFICATIONS_PUSH_TRANSPORT === 'log') {
    issues.push('NOTIFICATIONS_PUSH_TRANSPORT: log is refused in production.');
  }
  return issues;
};
