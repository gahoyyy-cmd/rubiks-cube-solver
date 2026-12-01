# Rubik's Cube solver — make.fun bounty entry

A two-phase (Kociemba-style) 3x3x3 solver written from scratch in plain JavaScript,
entered in make.fun's "Build the best Rubik's Cube solver, 29 November 2026".

- `main.ts` — entry point: reads each instance's `cube.txt` from the input dir,
  writes `solution.txt` per instance.
- `solver.mjs` — the solver: cubie model, phase-1/phase-2 coordinates and pruning
  tables (built at startup), IDA* search, plus deterministic shortening across
  whole-cube rotations and the inverse cube.

All search budgets are node counts, never the clock, so two runs of the program on
the same set write byte-identical output. No dependencies; Node 22 runs it as-is.

Local check with the competition kit:

```
node cli/makefun.mjs grade-local --kit <kit dir> --bot <this repo> --driver docker
```

Practice-set result: 676,398 of 1,000,000 (house baseline two-phase 1.0.0: 564,967),
slowest execution about 16.5 s of the 60 s wall budget.

MIT licensed — see `LICENSE`.
