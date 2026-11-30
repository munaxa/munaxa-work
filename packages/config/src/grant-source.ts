/** The settings this reads; `Environment` satisfies it structurally, so no import cycle. */
export interface GrantSourceSettings {
  readonly NODE_ENV: string;
  readonly PLATFORM_AUTH_TOKEN_GRANTS?: string | undefined;
  readonly PLATFORM_AUTH_TOKEN_GRANTS_UNTIL?: string | undefined;
}

/**
 * `PLATFORM_AUTH_TOKEN_GRANTS=accept` is a rollout bridge (ADR-0081): in production it needs a last
 * day, and the service refuses to start after it (security review M-6, L-3).
 */
export const tokenGrantIssues = (
  environment: GrantSourceSettings,
  today: string = new Date().toISOString().slice(0, 10),
): readonly string[] => {
  if (
    environment.NODE_ENV !== 'production' ||
    environment.PLATFORM_AUTH_TOKEN_GRANTS !== 'accept'
  ) {
    return [];
  }
  const until = environment.PLATFORM_AUTH_TOKEN_GRANTS_UNTIL;
  if (until === undefined) {
    return [
      'PLATFORM_AUTH_TOKEN_GRANTS_UNTIL: required with PLATFORM_AUTH_TOKEN_GRANTS=accept in production (the last day the rollout fallback may run).',
    ];
  }
  return until < today
    ? [
        `PLATFORM_AUTH_TOKEN_GRANTS: "accept" ended on ${until}. Set PLATFORM_AUTH_TOKEN_GRANTS=refuse once Identity answers grants (ADR-0081).`,
      ]
    : [];
};
