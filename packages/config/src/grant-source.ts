/** The settings this reads; `Environment` satisfies it structurally, so no import cycle. */
export interface GrantSourceSettings {
  readonly NODE_ENV: string;
  readonly PLATFORM_AUTH_TOKEN_GRANTS?: string | undefined;
  readonly PLATFORM_AUTH_TOKEN_GRANTS_UNTIL?: string | undefined;
}

/** The longest a rollout window may be set ahead, counted from the day the process starts (N-2). */
export const TOKEN_GRANTS_MAX_DAYS = 90;

const utcToday = (): string => new Date().toISOString().slice(0, 10);

const daysAfter = (day: string, days: number): string =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/**
 * Whether the rollout fallback is still open today: `accept` was asked for, and its last day, when
 * one is set, has not passed. Asked on every request, not only at start (security review N-2), so
 * a process that outlives the last day stops reading token grants that same day and carries on in
 * `refuse`, rather than reading them until it restarts.
 */
export const tokenGrantsOpen = (
  environment: GrantSourceSettings,
  today: string = utcToday(),
): boolean => {
  if (environment.PLATFORM_AUTH_TOKEN_GRANTS !== 'accept') return false;
  const until = environment.PLATFORM_AUTH_TOKEN_GRANTS_UNTIL;
  return until === undefined || today <= until;
};

/**
 * `PLATFORM_AUTH_TOKEN_GRANTS=accept` is a rollout bridge (ADR-0081): in production it needs a last
 * day, at most 90 days ahead (N-2), and the service refuses to start after it (review M-6, L-3).
 */
export const tokenGrantIssues = (
  environment: GrantSourceSettings,
  today: string = utcToday(),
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
  if (until < today) {
    return [
      `PLATFORM_AUTH_TOKEN_GRANTS: "accept" ended on ${until}. Set PLATFORM_AUTH_TOKEN_GRANTS=refuse once Identity answers grants (ADR-0081).`,
    ];
  }
  const latest = daysAfter(today, TOKEN_GRANTS_MAX_DAYS);
  return until > latest
    ? [
        `PLATFORM_AUTH_TOKEN_GRANTS_UNTIL: ${until} is more than ${String(TOKEN_GRANTS_MAX_DAYS)} days ahead; the latest allowed today is ${latest} (security review N-2).`,
      ]
    : [];
};
