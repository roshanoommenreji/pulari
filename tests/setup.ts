import * as fc from 'fast-check';

/**
 * Fixed seed so property-test runs are reproducible. fast-check includes the
 * seed in every failure message ("seed: ..."); to replay with another seed,
 * change this constant or pass `{ seed }` to a single `fc.assert`.
 */
export const FC_SEED = 20260101;

fc.configureGlobal({
  numRuns: 100,
  seed: FC_SEED,
  // Keep the seed and counterexample path in the failure report.
  verbose: fc.VerbosityLevel.Verbose,
});
