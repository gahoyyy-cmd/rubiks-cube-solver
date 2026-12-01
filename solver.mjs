// Two-phase Rubik's Cube solver (Kociemba-style coordinates and pruning tables, built from
// scratch for this entry) with inverse-cube variants and deterministic, node-budgeted
// shortening. No clock, no randomness: the same input always produces the same output.
//
// Cube model (the contest's published definition, Kociemba facelet order U,R,F,D,L,B):
//   corners URF,UFL,ULB,UBR,DFR,DLF,DBL,DRB; edges UR,UF,UL,UB,DR,DF,DL,DB,FR,FL,BL,BR.
//   A move is face*3 + power, power 0 = clockwise quarter, 1 = half, 2 = counter-quarter.

const FACES = 'URFDLB';

// The six clockwise quarter turns as cubie permutations/orientation changes.
const BASIC = [
  { cp: [3, 0, 1, 2, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // U
  { cp: [4, 1, 2, 0, 7, 5, 6, 3], co: [2, 0, 0, 1, 1, 0, 0, 2], ep: [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // R
  { cp: [1, 5, 2, 3, 0, 4, 6, 7], co: [1, 2, 0, 0, 2, 1, 0, 0], ep: [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] }, // F
  { cp: [0, 1, 2, 3, 5, 6, 7, 4], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // D
  { cp: [0, 2, 6, 3, 4, 1, 5, 7], co: [0, 1, 2, 0, 0, 2, 1, 0], ep: [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // L
  { cp: [0, 1, 3, 7, 4, 5, 2, 6], co: [0, 0, 1, 2, 0, 0, 2, 1], ep: [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] }, // B
];

const CORNER_FACELET = [
  [8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11],
  [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51],
];
const EDGE_FACELET = [
  [5, 10], [7, 19], [3, 37], [1, 46], [32, 16], [28, 25],
  [30, 43], [34, 52], [23, 12], [21, 41], [50, 39], [48, 14],
];
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

export function fromFacelets(str) {
  if (typeof str !== 'string' || str.length !== 54) return null;
  const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
  for (let i = 0; i < 8; i++) {
    let ori = -1;
    for (let n = 0; n < 3; n++) {
      const c = str[CORNER_FACELET[i][n]];
      if (c === 'U' || c === 'D') { ori = n; break; }
    }
    if (ori < 0) return null;
    const name = str[CORNER_FACELET[i][ori]] + str[CORNER_FACELET[i][(ori + 1) % 3]] + str[CORNER_FACELET[i][(ori + 2) % 3]];
    const j = CORNER_COLOR.indexOf(name);
    if (j < 0) return null;
    cp[i] = j; co[i] = ori;
  }
  for (let i = 0; i < 12; i++) {
    let ori = -1;
    for (let n = 0; n < 2; n++) {
      const c = str[EDGE_FACELET[i][n]];
      if (c === 'U' || c === 'D') { ori = n; break; }
    }
    if (ori < 0) {
      for (let n = 0; n < 2; n++) {
        const c = str[EDGE_FACELET[i][n]];
        if (c === 'F' || c === 'B') { ori = n; break; }
      }
    }
    if (ori < 0) return null;
    const name = str[EDGE_FACELET[i][ori]] + str[EDGE_FACELET[i][(ori + 1) % 2]];
    const j = EDGE_COLOR.indexOf(name);
    if (j < 0) return null;
    ep[i] = j; eo[i] = ori;
  }
  return { cp, co, ep, eo };
}

export function toFacelets(c) {
  const out = new Array(54);
  for (let i = 0; i < 6; i++) out[9 * i + 4] = FACES[i];
  for (let i = 0; i < 8; i++) for (let n = 0; n < 3; n++) out[CORNER_FACELET[i][(n + c.co[i]) % 3]] = CORNER_COLOR[c.cp[i]][n];
  for (let i = 0; i < 12; i++) for (let n = 0; n < 2; n++) out[EDGE_FACELET[i][(n + c.eo[i]) % 2]] = EDGE_COLOR[c.ep[i]][n];
  return out.join('');
}

function multiply(a, b) {
  const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
  for (let to = 0; to < 8; to++) {
    const from = b.cp[to];
    cp[to] = a.cp[from];
    co[to] = (a.co[from] + b.co[to]) % 3;
  }
  for (let to = 0; to < 12; to++) {
    const from = b.ep[to];
    ep[to] = a.ep[from];
    eo[to] = (a.eo[from] + b.eo[to]) % 2;
  }
  return { cp, co, ep, eo };
}

const IDENTITY = { cp: [0, 1, 2, 3, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] };

// MOVE_CUBIE[m] for m in 0..17: face = m/3, power = m%3 (0 quarter, 1 half, 2 counter-quarter).
const MOVE_CUBIE = [];
for (let f = 0; f < 6; f++) {
  let t = IDENTITY;
  for (let p = 0; p < 3; p++) {
    t = multiply(t, BASIC[f]);
    MOVE_CUBIE.push(t);
  }
}

export function applyMoves(cube, moves) {
  let c = cube;
  for (const m of moves) c = multiply(c, MOVE_CUBIE[m]);
  return c;
}

export function inverseCube(c) {
  const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
  const invCp = new Array(8), invEp = new Array(12);
  for (let i = 0; i < 8; i++) invCp[c.cp[i]] = i;
  for (let i = 0; i < 8; i++) { cp[i] = invCp[i]; co[i] = (3 - c.co[invCp[i]]) % 3; }
  for (let i = 0; i < 12; i++) invEp[c.ep[i]] = i;
  for (let i = 0; i < 12; i++) { ep[i] = invEp[i]; eo[i] = c.eo[invEp[i]]; }
  return { cp, co, ep, eo };
}

export function isSolved(c) {
  for (let i = 0; i < 8; i++) if (c.cp[i] !== i || c.co[i] !== 0) return false;
  for (let i = 0; i < 12; i++) if (c.ep[i] !== i || c.eo[i] !== 0) return false;
  return true;
}

export function moveName(m) {
  return FACES[(m / 3) | 0] + (m % 3 === 1 ? '2' : m % 3 === 2 ? "'" : '');
}

const INV_POWER = [2, 1, 0];
export function invertMoves(moves) {
  const out = new Array(moves.length);
  for (let i = 0; i < moves.length; i++) {
    const m = moves[moves.length - 1 - i];
    out[i] = ((m / 3) | 0) * 3 + INV_POWER[m % 3];
  }
  return out;
}

// ---------------- coordinates ----------------

const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];
function permRank(p, n) {
  let rank = 0;
  for (let i = 0; i < n - 1; i++) {
    let smaller = 0;
    for (let j = i + 1; j < n; j++) if (p[j] < p[i]) smaller++;
    rank += smaller * FACT[n - 1 - i];
  }
  return rank;
}
function permUnrank(rank, n) {
  const p = new Array(n);
  const avail = [];
  for (let i = 0; i < n; i++) avail.push(i);
  for (let i = 0; i < n; i++) {
    const f = FACT[n - 1 - i];
    const k = (rank / f) | 0;
    rank -= k * f;
    p[i] = avail.splice(k, 1)[0];
  }
  return p;
}

function getTwist(co) { let t = 0; for (let i = 0; i < 7; i++) t = t * 3 + co[i]; return t; }
function setTwist(t) {
  const co = new Array(8);
  let sum = 0;
  for (let i = 6; i >= 0; i--) { co[i] = t % 3; sum += co[i]; t = (t / 3) | 0; }
  co[7] = (3 - (sum % 3)) % 3;
  return co;
}
function getFlip(eo) { let f = 0; for (let i = 0; i < 11; i++) f = f * 2 + eo[i]; return f; }
function setFlip(f) {
  const eo = new Array(12);
  let sum = 0;
  for (let i = 10; i >= 0; i--) { eo[i] = f % 2; sum += eo[i]; f = (f / 2) | 0; }
  eo[11] = sum % 2;
  return eo;
}

const BINOM = [];
for (let n = 0; n <= 12; n++) { BINOM.push(new Array(13).fill(0)); for (let k = 0; k <= n; k++) BINOM[n][k] = k === 0 || k === n ? 1 : BINOM[n - 1][k - 1] + BINOM[n - 1][k]; }
function Cnk(n, k) { return k < 0 || k > n || n < 0 ? 0 : BINOM[n][k]; }

// Slice coordinate: positions of the four slice edges (values 8..11), ranked so the solved
// cube (positions 8,9,10,11) is 0.
function getSlice(ep) {
  const q = [];
  for (let j = 0; j < 12; j++) if (ep[j] >= 8) q.push(j);
  let rank = 0;
  for (let i = 0; i < 4; i++) rank += Cnk(11 - q[3 - i], i + 1);
  return rank;
}
function setSlice(rank) {
  const s = [0, 0, 0, 0];
  for (let i = 3; i >= 0; i--) {
    let v = i;
    while (Cnk(v + 1, i + 1) <= rank) v++;
    s[i] = v;
    rank -= Cnk(v, i + 1);
  }
  const pos = new Set();
  for (let i = 0; i < 4; i++) pos.add(11 - s[i]);
  const ep = new Array(12);
  let sliceEdge = 8, other = 0;
  for (let j = 0; j < 12; j++) ep[j] = pos.has(j) ? sliceEdge++ : other++;
  return ep;
}

const getCornerPerm = (cp) => permRank(cp, 8);
const setCornerPerm = (r) => permUnrank(r, 8);
const getEdgePerm = (ep) => permRank(ep.slice(0, 8), 8);
function setEdgePerm(r) {
  const p = permUnrank(r, 8);
  return [...p, 8, 9, 10, 11];
}
const getSlicePerm = (ep) => permRank(ep.slice(8, 12).map((x) => x - 8), 4);
function setSlicePerm(r) {
  const p = permUnrank(r, 4).map((x) => x + 8);
  return [0, 1, 2, 3, 4, 5, 6, 7, ...p];
}

// ---------------- move tables over coordinates ----------------

const G1 = [0, 1, 2, 9, 10, 11, 4, 7, 13, 16]; // U,U2,U',D,D2,D',R2,F2,L2,B2

let twistMove, flipMove, sliceMove, cpMove, epMove, spMove;
let pruneTS, pruneFS, pruneCS, pruneES;
let tablesReady = false;

function buildPrune(sizeA, sizeB, moveA, moveB, moves, strideA) {
  const dist = new Uint8Array(sizeA * sizeB).fill(255);
  dist[0] = 0;
  const queue = new Int32Array(sizeA * sizeB);
  let head = 0, tail = 0;
  queue[tail++] = 0;
  while (head < tail) {
    const cur = queue[head++];
    const a = (cur / sizeB) | 0, b = cur % sizeB;
    const d = dist[cur] + 1;
    for (const m of moves) {
      const na = moveA[a * strideA + m], nb = moveB[b * strideA + m];
      const idx = na * sizeB + nb;
      if (dist[idx] === 255) { dist[idx] = d; queue[tail++] = idx; }
    }
  }
  return dist;
}

export function initTables() {
  if (tablesReady) return;
  twistMove = new Int32Array(2187 * 18);
  for (let t = 0; t < 2187; t++) {
    const co = setTwist(t);
    for (let m = 0; m < 18; m++) {
      const mc = MOVE_CUBIE[m];
      const nco = new Array(8);
      for (let to = 0; to < 8; to++) nco[to] = (co[mc.cp[to]] + mc.co[to]) % 3;
      twistMove[t * 18 + m] = getTwist(nco);
    }
  }
  flipMove = new Int32Array(2048 * 18);
  for (let f = 0; f < 2048; f++) {
    const eo = setFlip(f);
    for (let m = 0; m < 18; m++) {
      const mc = MOVE_CUBIE[m];
      const neo = new Array(12);
      for (let to = 0; to < 12; to++) neo[to] = eo[mc.ep[to]] ^ mc.eo[to];
      flipMove[f * 18 + m] = getFlip(neo);
    }
  }
  sliceMove = new Int32Array(495 * 18);
  for (let s = 0; s < 495; s++) {
    const ep = setSlice(s);
    for (let m = 0; m < 18; m++) {
      const mc = MOVE_CUBIE[m];
      const nep = new Array(12);
      for (let to = 0; to < 12; to++) nep[to] = ep[mc.ep[to]];
      sliceMove[s * 18 + m] = getSlice(nep);
    }
  }
  cpMove = new Int32Array(40320 * 18);
  for (let c = 0; c < 40320; c++) {
    const cp = setCornerPerm(c);
    for (let m = 0; m < 18; m++) {
      const mc = MOVE_CUBIE[m];
      const ncp = new Array(8);
      for (let to = 0; to < 8; to++) ncp[to] = cp[mc.cp[to]];
      cpMove[c * 18 + m] = getCornerPerm(ncp);
    }
  }
  // Phase-2 tables are indexed by G1 slot (0..9) rather than move number.
  epMove = new Int32Array(40320 * 10);
  spMove = new Int32Array(24 * 10);
  const epMoveByMove = new Int32Array(40320 * 18);
  const spMoveByMove = new Int32Array(24 * 18);
  for (let e = 0; e < 40320; e++) {
    const ep = setEdgePerm(e);
    for (const m of G1) {
      const mc = MOVE_CUBIE[m];
      const nep = new Array(12);
      for (let to = 0; to < 12; to++) nep[to] = ep[mc.ep[to]];
      epMoveByMove[e * 18 + m] = getEdgePerm(nep);
    }
  }
  for (let s = 0; s < 24; s++) {
    const ep = setSlicePerm(s);
    for (const m of G1) {
      const mc = MOVE_CUBIE[m];
      const nep = new Array(12);
      for (let to = 0; to < 12; to++) nep[to] = ep[mc.ep[to]];
      spMoveByMove[s * 18 + m] = getSlicePerm(nep);
    }
  }
  for (let e = 0; e < 40320; e++) for (let k = 0; k < 10; k++) epMove[e * 10 + k] = epMoveByMove[e * 18 + G1[k]];
  for (let s = 0; s < 24; s++) for (let k = 0; k < 10; k++) spMove[s * 10 + k] = spMoveByMove[s * 18 + G1[k]];
  const cpMoveG1 = new Int32Array(40320 * 10);
  for (let c = 0; c < 40320; c++) for (let k = 0; k < 10; k++) cpMoveG1[c * 10 + k] = cpMove[c * 18 + G1[k]];

  pruneTS = buildPrune(2187, 495, twistMove, sliceMove, ALL18, 18);
  pruneFS = buildPrune(2048, 495, flipMove, sliceMove, ALL18, 18);
  pruneCS = buildPrune(40320, 24, cpMoveG1, spMove, G1SLOTS, 10);
  pruneES = buildPrune(40320, 24, epMove, spMove, G1SLOTS, 10);
  tablesReady = true;
}
const ALL18 = Array.from({ length: 18 }, (_, i) => i);
const G1SLOTS = Array.from({ length: 10 }, (_, i) => i);
// Alternative phase-1 move orders for deep attempts: a different order explores a
// different part of the space first, which sometimes finds a tight solution far sooner.
export const ORDER_REV = ALL18.slice().reverse();
export const ORDER_ALT = [1, 10, 4, 13, 7, 16, 0, 9, 3, 12, 6, 15, 2, 11, 5, 14, 8, 17];

// ---------------- search ----------------

class BudgetOut extends Error {}

function faceOf(m) { return (m / 3) | 0; }
function axisOf(m) { return faceOf(m) % 3; }

// Phase 2: IDA* in G1 on (cornerPerm, edgePerm, slicePerm). Returns move list or null.
function phase2(cube2, limit, budget) {
  const cp0 = getCornerPerm(cube2.cp), ep0 = getEdgePerm(cube2.ep), sp0 = getSlicePerm(cube2.ep);
  const h0 = Math.max(pruneCS[cp0 * 24 + sp0], pruneES[ep0 * 24 + sp0]);
  const path = [];
  for (let depth = h0; depth <= limit; depth++) {
    if (dfs2(cp0, ep0, sp0, depth, -1)) return path.slice();
  }
  return null;

  function dfs2(cp, ep, sp, depth, lastMove) {
    if (++budget.n > budget.cap) throw new BudgetOut();
    if (depth === 0) return cp === 0 && ep === 0 && sp === 0;
    const h = Math.max(pruneCS[cp * 24 + sp], pruneES[ep * 24 + sp]);
    if (h > depth) return false;
    for (let k = 0; k < 10; k++) {
      const m = G1[k];
      if (lastMove >= 0) {
        if (axisOf(m) === axisOf(lastMove)) {
          if (faceOf(m) === faceOf(lastMove)) continue;
          if (faceOf(m) < faceOf(lastMove)) continue;
        }
      }
      path.push(m);
      if (dfs2(cpMove[cp * 18 + m], epMove[ep * 10 + k], spMove[sp * 10 + k], depth - 1, m)) return true;
      path.pop();
    }
    return false;
  }
}

// Phase 1 + phase 2: find a solution of length <= maxLen. Returns { moves, proven } where
// proven means the search space was exhausted (no solution <= maxLen exists).
export function findSolution(cube, maxLen, budget, order = ALL18) {
  const t0 = getTwist(cube.co), f0 = getFlip(cube.eo), s0 = getSlice(cube.ep);
  const h0 = Math.max(pruneTS[t0 * 495 + s0], pruneFS[f0 * 495 + s0]);
  const path = new Int8Array(28);
  let plen = 0;
  let proven = true;
  // Phase 1 never needs more than 13 moves (the phase-1 coordinate space has diameter 12);
  // deeper phase-1 "solutions" only waste the budget in unpruned tree.
  const d1Max = Math.min(maxLen, 13);
  for (let d1 = h0; d1 <= d1Max; d1++) {
    try {
      const r = dfs1(t0, f0, s0, d1);
      if (r) return { moves: r, proven: false };
    } catch (e) {
      if (e instanceof BudgetOut) { proven = false; break; }
      throw e;
    }
  }
  return { moves: null, proven };

  function dfs1(t, f, s, depth) {
    if (++budget.n > budget.cap) throw new BudgetOut();
    if (t === 0 && f === 0 && s === 0) {
      // In G1: phase 2 may finish from here, whatever the remaining phase-1 depth is.
      const cube2 = applyMoves(cube, path.slice(0, plen));
      const rest = phase2(cube2, maxLen - plen, budget);
      if (rest) return mergeJunction(path.slice(0, plen), rest);
      if (depth === 0) return null;
    } else if (depth === 0) return null;
    const lastMove = plen ? path[plen - 1] : -1;
    const lastAxis = lastMove >= 0 ? axisOf(lastMove) : -1;
    const lastFace = lastMove >= 0 ? faceOf(lastMove) : -1;
    for (const m of order) {
      if (lastMove >= 0 && axisOf(m) === lastAxis) {
        if (faceOf(m) === lastFace) continue;
        if (faceOf(m) < lastFace) continue;
      }
      const nt = twistMove[t * 18 + m], nf = flipMove[f * 18 + m], ns = sliceMove[s * 18 + m];
      // Child-side prune, inlined: skip the call when the child's own bound already
      // exceeds its depth (the child would return at once). G1 children have bound 0.
      if (depth > 1 && Math.max(pruneTS[nt * 495 + ns], pruneFS[nf * 495 + ns]) > depth - 1) continue;
      path[plen++] = m;
      const r = dfs1(nt, nf, ns, depth - 1);
      if (r) return r;
      plen--;
    }
    return null;
  }
}

// Join phase-1 and phase-2 move lists, merging a same-face junction if present.
function mergeJunction(a, b) {
  if (a.length && b.length && faceOf(a[a.length - 1]) === faceOf(b[0])) {
    const quarters = (p) => (p === 0 ? 1 : p === 1 ? 2 : 3);
    const total = (quarters(a[a.length - 1] % 3) + quarters(b[0] % 3)) % 4;
    const mid = total === 0 ? [] : [faceOf(a[a.length - 1]) * 3 + (total === 1 ? 0 : total === 2 ? 1 : 2)];
    return [...a.slice(0, -1), ...mid, ...b.slice(1)];
  }
  return [...a, ...b];
}

// ---------------- whole-cube rotations (extra two-phase viewpoints) ----------------
// Each facelet gets 3D coordinates (position, outward normal) from the net; a rotation
// permutes facelets. Solving the rotated cube and mapping the move faces back gives a
// solution of the original cube from a different phase-1/phase-2 split.
const FACELET_POS = [];
const FACELET_NORM = [];
for (let f = 0; f < 6; f++) {
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      let pos, norm;
      if (f === 0) { pos = [c - 1, 1, r - 1]; norm = [0, 1, 0]; }        // U
      else if (f === 1) { pos = [1, 1 - r, 1 - c]; norm = [1, 0, 0]; }   // R
      else if (f === 2) { pos = [c - 1, 1 - r, 1]; norm = [0, 0, 1]; }   // F
      else if (f === 3) { pos = [c - 1, -1, 1 - r]; norm = [0, -1, 0]; } // D
      else if (f === 4) { pos = [-1, 1 - r, c - 1]; norm = [-1, 0, 0]; } // L
      else { pos = [1 - c, 1 - r, -1]; norm = [0, 0, -1]; }              // B
      FACELET_POS.push(pos);
      FACELET_NORM.push(norm);
    }
  }
}
const NORM_TO_FACE = { '0,1,0': 0, '1,0,0': 1, '0,0,1': 2, '0,-1,0': 3, '-1,0,0': 4, '0,0,-1': 5 };
const FACELET_INDEX = new Map();
for (let i = 0; i < 54; i++) FACELET_INDEX.set(FACELET_POS[i].join(',') + '|' + FACELET_NORM[i].join(','), i);

function buildRotation(rotFn) {
  const perm = new Int32Array(54);
  const faceFwd = new Array(6);
  for (let f = 0; f < 6; f++) {
    const n = rotFn(FACELET_NORM[f * 9 + 4]);
    faceFwd[f] = NORM_TO_FACE[n.join(',')];
  }
  for (let i = 0; i < 54; i++) {
    const p = rotFn(FACELET_POS[i]), n = rotFn(FACELET_NORM[i]);
    perm[i] = FACELET_INDEX.get(p.join(',') + '|' + n.join(','));
  }
  const faceInv = new Array(6);
  for (let f = 0; f < 6; f++) faceInv[faceFwd[f]] = f;
  return { perm, faceFwd, faceInv };
}
const ROT_ID = { perm: Int32Array.from({ length: 54 }, (_, i) => i), faceFwd: [0, 1, 2, 3, 4, 5], faceInv: [0, 1, 2, 3, 4, 5] };
const ROT_X = buildRotation(([x, y, z]) => [x, -z, y]); // F/B axis becomes the U/D axis
const ROT_Z = buildRotation(([x, y, z]) => [-y, x, z]); // R/L axis becomes the U/D axis
const ROTATIONS = [ROT_ID, ROT_X, ROT_Z];

function rotateFacelets(str, perm) {
  const out = new Array(54);
  for (let i = 0; i < 54; i++) out[perm[i]] = str[i];
  return out.join('');
}
function mapMoveFaces(moves, faceMap) {
  return moves.map((m) => faceMap[(m / 3) | 0] * 3 + (m % 3));
}

// First solution for a cube (fast two-phase, generous caps). Returns a move list.
export function solveFirst(cube) {
  initTables();
  if (isSolved(cube)) return [];
  const budget = { n: 0, cap: 8000000 };
  for (const cap of [22, 24, 28]) {
    const r = findSolution(cube, cap, budget);
    if (r.moves) return r.moves;
  }
  return null;
}

// One shortening round: try to beat `best` by one move, across rotations and the inverse
// cube, each attempt capped at attemptCap nodes drawn from the shared budget.
// Returns { best, success }.
export function shortenRound(cube, best, budget, attemptCap) {
  const facelets = toFacelets(cube);
  const target = best.length - 1;
  if (target < 12) return { best, success: false };
  for (const rot of ROTATIONS) {
    const rc = rot === ROT_ID ? cube : fromFacelets(rotateFacelets(facelets, rot.perm));
    for (const inv of [false, true]) {
      if (budget.n >= budget.cap) return { best, success: false };
      const vc = inv ? inverseCube(rc) : rc;
      const attempt = { n: 0, cap: Math.min(attemptCap, budget.cap - budget.n) };
      const r = findSolution(vc, target, attempt);
      budget.n += attempt.n;
      if (r.moves) {
        let moves = inv ? invertMoves(r.moves) : r.moves;
        moves = mapMoveFaces(moves, rot.faceInv);
        if (isSolved(applyMoves(cube, moves))) return { best: moves, success: true };
      }
    }
  }
  return { best, success: false };
}

// Solve one cube end to end (used by tests): first solution plus shortening rounds on a
// private budget with escalating attempt caps.
export function solve(cube, nodeCap) {
  const first = solveFirst(cube);
  if (!first) return null;
  const budget = { n: 0, cap: nodeCap };
  let best = first;
  for (const cap of [250000, 1000000, 3000000]) {
    for (;;) {
      const r = shortenRound(cube, best, budget, cap);
      best = r.best;
      if (!r.success || budget.n >= budget.cap) break;
    }
    if (budget.n >= budget.cap) break;
  }
  return best;
}
