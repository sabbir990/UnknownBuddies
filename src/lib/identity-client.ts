/**
 * Client-side anonymous-identity helpers.
 *
 * There is no sign-in step in UnknownBuddy: an anonymous identity is
 * created silently the first time an action needs one. These helpers
 * keep that invisible — concurrent actions share one creation, and a
 * stale stored identity (e.g. from before the database was connected)
 * is replaced once and the original action retried, instead of ever
 * showing the user a sign-in error.
 */

export const SESSION_START_ERROR =
  "Something went wrong starting your anonymous session — please try again.";

export function isAuthError(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    (err as { status?: unknown }).status === 401
  );
}

/** Run `call`; on a 401, run `recover` once (fresh identity) and retry once. */
export async function withStaleIdentityRetry<T>(
  call: () => Promise<T>,
  recover: () => Promise<void>,
): Promise<T> {
  try {
    return await call();
  } catch (err) {
    if (!isAuthError(err)) throw err;
    await recover();
    return call();
  }
}

/**
 * Dedupe concurrent async creation: while one creation is in flight,
 * every caller gets the same promise, so double-taps cannot create
 * multiple anonymous identities.
 */
export class IdentityCreator<T> {
  private pending: Promise<T> | null = null;

  ensure(create: () => Promise<T>): Promise<T> {
    if (!this.pending) {
      this.pending = create().finally(() => {
        this.pending = null;
      });
    }
    return this.pending;
  }
}
