// Pure helpers for Phase 5 recovery polling. Kept separate from chatStore
// so it can be unit tested without booting Zustand / localStorage.

export const RECOVERY_INITIAL_MS = 1_500;
export const RECOVERY_CAP_MS = 30_000;
export const RECOVERY_BUDGET_MS = 10 * 60_000;
export const RECOVERY_MAX_NOT_FOUND = 4;

/** Double the current delay, capped at RECOVERY_CAP_MS. */
export function nextRecoveryDelayMs(current: number): number {
  return Math.min(current * 2, RECOVERY_CAP_MS);
}
