// Entry point: read every instance under the input dir, solve its cube, write solution.txt.
// Pass A gives every cube one visit of cheap shortening rounds (all rotations and the
// inverse). Pass B then sweeps the cubes still at 19+, longest first, one target round
// per cube per sweep with a growing per-attempt allowance, so no single cube's hard
// target can starve the others. All budgets are search-node counts, never the clock,
// so two runs write identical bytes.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ORDER_ALT, applyMoves, findSolution, fromFacelets, initTables, inverseCube, invertMoves, isSolved, moveName, shortenRound, solveFirst } from './solver.mjs';

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const GLOBAL_NODE_BUDGET = 34000000;

initTables();
const ids = readdirSync(I).sort();
const cubes = new Map();
const best = new Map();
for (const id of ids) {
  const cube = fromFacelets(readFileSync(join(I, id, 'cube.txt'), 'utf8').trim());
  cubes.set(id, cube);
  best.set(id, cube ? solveFirst(cube) : null);
}
const budget = { n: 0, cap: GLOBAL_NODE_BUDGET };
const byLengthDesc = () => ids.filter((id) => cubes.get(id) && best.get(id)).sort((a, b) => best.get(b).length - best.get(a).length);

// Pass A: one visit per cube, cheap rounds while they keep succeeding.
for (const id of byLengthDesc()) {
  while (budget.n < budget.cap) {
    const r = shortenRound(cubes.get(id), best.get(id), budget, 150000);
    best.set(id, r.best);
    if (!r.success) break;
  }
}
// Pass B: sweeps with growing allowances.
const done = new Set();
for (const allowance of [1500000, 4000000, 8000000]) {
  for (const id of byLengthDesc()) {
    if (done.has(id) || best.get(id).length < 19) continue;
    const cube = cubes.get(id);
    const inv = inverseCube(cube);
    const target = best.get(id).length - 1;
    const tries = [
      { vc: cube, cap: allowance, order: undefined },
      { vc: inv, cap: allowance, order: undefined },
      { vc: cube, cap: allowance / 2, order: ORDER_ALT },
      { vc: inv, cap: allowance / 2, order: ORDER_ALT },
    ];
    let moved = false;
    for (const t of tries) {
      if (budget.n >= budget.cap) break;
      const attempt = { n: 0, cap: Math.min(t.cap, budget.cap - budget.n) };
      const r = findSolution(t.vc, target, attempt, t.order);
      budget.n += attempt.n;
      if (r.moves) {
        const moves = t.vc === cube ? r.moves : invertMoves(r.moves);
        if (isSolved(applyMoves(cube, moves))) { best.set(id, moves); moved = true; }
        break;
      }
    }
    if (!moved && allowance === 8000000) done.add(id);
  }
  if (budget.n >= budget.cap) break;
}
for (const id of ids) {
  const moves = best.get(id);
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), (moves ?? []).map(moveName).join(' ') + '\n');
}
