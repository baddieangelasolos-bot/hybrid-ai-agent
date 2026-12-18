---
name: writing-tests
description: Write small, reliable tests for a function or feature, including the failure cases
tags: test, tests, testing, unit test, assert, coverage, tdd, regression, code
---
1. Start from behaviour: one sentence per test ("returns X when Y").
2. Cover: the normal case, an empty or missing input, a boundary value, and one clearly invalid input.
3. For a bug fix, write the failing test FIRST, watch it fail, then fix, then watch it pass.
4. No network or clock in unit tests: pass them in or fake them.
5. One reason to fail per test; names that read like sentences; no logic (no loops or ifs) inside tests.
6. Run the tests and report the real result (count passed and failed). Never claim a pass you did not see.
