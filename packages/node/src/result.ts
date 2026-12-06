/** Why something failed: `invalid` (the input is not a valid preset or option), `io` (a file could not be read), `limit` (a size or work limit), `evaluate` (a formula or scene error), `encode` (the image could not be created). */
export type FailureKind = "invalid" | "io" | "limit" | "evaluate" | "encode";

/** The failure half of every library result. `errors` are complete sentences with no program name. */
export interface Failure {
  ok: false;
  kind: FailureKind;
  errors: string[];
}

export function failure(kind: FailureKind, ...errors: string[]): Failure {
  return { ok: false, kind, errors };
}
