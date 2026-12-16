import fc from 'fast-check';

// Property tests check the same generated cases on every run, so `npm run verify` gives the
// same result for every contributor and in CI. A failure reports the counterexample and its
// path: give `{ path, endOnFailure: true }` to `fc.assert` to run that case again.
fc.configureGlobal({ seed: 20261216 });
