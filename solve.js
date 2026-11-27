// Fast interned Myers — compact V-trace, exact deletion-tie.
//
// A fresh, dependency-free reimplementation of the makefun-diff 1.0.0 patch
// rule (bounty RULES.txt): lines are cut after every "\n" (a last line with no
// "\n" is a line too; the empty text has no lines), interned once to integer
// ids shared by both texts, the common prefix then suffix are trimmed, and
// Myers's greedy search runs on the ids in typed arrays with the deletion
// taken when deletion and insertion reach the same point and no edge diagonal
// pruned. The patch is rebuilt with the same header, hunk merging (3 kept
// lines of context, runs at most 6 kept lines apart share a hunk) and "%"
// handling as the reference, so the output is byte-identical to it.
//
// Nothing here is copied from the vendor reference: the search, the trace
// backtrack and the patch builder below are written from the rule as stated.

const KEEP = 0;
const DEL = 1;
const INS = 2;
const CONTEXT = 3;

/**
 * A pool of V-trace slices, reused across cases in one process: slice d is
 * an Int32Array of length d + 1, and every slot is written by the search
 * before it is read, so a reused slice never leaks a stale value. This keeps
 * the search from allocating (and the allocator from freeing) thousands of
 * buffers per case.
 */
const tracePool = [];
function traceSlice(d) {
  let s = tracePool[d];
  if (s === undefined || s.length < d + 1) {
    s = new Int32Array(d + 1);
    tracePool[d] = s;
  }
  return s;
}

/**
 * Split a text into lines and intern each line to an integer id. The maps and
 * the id counter are shared by both texts, so equal lines get equal ids.
 * Returns { parts, ids }: the line bodies (each WITHOUT its "\n" — only the
 * last line of a text can lack one, and the patch builder adds newlines back)
 * for patch output, and the ids as an Int32Array. Terminated lines and the
 * final unterminated line are interned in separate maps: the rules count
 * "foo\n" and a final "foo" as different lines, so they must never share an
 * id, while two final "foo"s (or two terminated "foo\n"s) must share one.
 */
function internLines(text, mapTerm, mapUnterm, counter) {
  const parts = text.split('\n');
  const last = parts.length - 1;
  const count = last + (parts[last] !== '' ? 1 : 0);
  const ids = new Int32Array(count);
  for (let i = 0; i < last; i++) {
    const part = parts[i];
    let id = mapTerm.get(part);
    if (id === undefined) {
      id = counter.next++;
      mapTerm.set(part, id);
    }
    ids[i] = id;
  }
  if (parts[last] !== '') {
    const part = parts[last];
    let id = mapUnterm.get(part);
    if (id === undefined) {
      id = counter.next++;
      mapUnterm.set(part, id);
    }
    ids[last] = id;
  }
  return { parts, ids };
}

/**
 * The edit runs of the trimmed id arrays, as [{ kind, count }] in order.
 * Forward Myers over the V trace (one Int32Array slice per d, indexed by
 * (k + d) / 2), then a backtrack from (n, m) that re-derives each step's
 * pre-snake point from the stored trace, so the run sequence is exactly the
 * reference's first path to both ends.
 */
function myersRuns(a, b) {
  const n = a.length;
  const m = b.length;
  if (n === 0 && m === 0) return [];
  const trace = [];
  // d = 0: the snake from the origin.
  let x = 0;
  while (x < n && x < m && a[x] === b[x]) x++;
  const v0 = traceSlice(0);
  v0[0] = x;
  trace.push(v0);
  if (x >= n && x >= m) return x > 0 ? [{ kind: KEEP, count: x }] : [];
  let D = -1;
  let kEnd = 0;
  const maxD = n + m;
  for (let d = 1; d <= maxD; d++) {
    const cur = traceSlice(d);
    const prev = trace[d - 1];
    for (let k = -d; k <= d; k += 2) {
      const j = (k + d) >> 1;
      // Deletion candidate: one old line past the (d-1)-point on k-1,
      // whose trace slot is j-1. Insertion candidate: one new line past
      // the (d-1)-point on k+1, whose trace slot is j. A move past either
      // text's end is no candidate; a -1 slot is a dead diagonal.
      let xDel = -1;
      let xIns = -1;
      if (j - 1 >= 0) {
        const pv = prev[j - 1];
        if (pv >= 0 && pv + 1 <= n) xDel = pv + 1;
      }
      if (j <= d - 1) {
        const pv = prev[j];
        if (pv >= 0 && pv - k <= m) xIns = pv;
      }
      if (xDel < 0 && xIns < 0) {
        cur[j] = -1;
        continue;
      }
      // The deletion when both reach the same point into the old text.
      x = xDel >= xIns ? xDel : xIns;
      let y = x - k;
      while (x < n && y < m && a[x] === b[y]) {
        x++;
        y++;
      }
      cur[j] = x;
      if (x >= n && y >= m) {
        D = d;
        kEnd = k;
        break;
      }
    }
    trace.push(cur);
    if (D >= 0) break;
  }
  if (D < 0) throw new Error('myers: the search ended without reaching both ends');
  // Backtrack from (n, m) at d = D. At each d the move into the current point
  // is re-derived from the stored trace with the same deletion-on-tie rule
  // and the same dead-diagonal rules, and its pre-snake point comes straight
  // from the trace, so no snake is ever re-walked or mis-split.
  const ops = [];
  x = n;
  let y = m;
  let k = kEnd;
  for (let d = D; d >= 1; d--) {
    const prev = trace[d - 1];
    const j = (k + d) >> 1;
    let xDel = -1;
    let xIns = -1;
    let delPrev = -1;
    let insPrev = -1;
    if (j - 1 >= 0) {
      const pv = prev[j - 1];
      if (pv >= 0 && pv + 1 <= n) {
        xDel = pv + 1;
        delPrev = pv;
      }
    }
    if (j <= d - 1) {
      const pv = prev[j];
      if (pv >= 0 && pv - k <= m) {
        xIns = pv;
        insPrev = pv;
      }
    }
    const isDel = xDel >= 0 && xIns >= 0 ? xDel >= xIns : xDel >= 0;
    let xs;
    let px;
    let py;
    if (isDel) {
      xs = xDel;
      px = delPrev;
      py = px - (k - 1);
    } else {
      xs = xIns;
      px = insPrev;
      py = px - (k + 1);
    }
    const keep = x - xs;
    if (keep > 0) ops.push({ kind: KEEP, count: keep });
    ops.push({ kind: isDel ? DEL : INS, count: 1 });
    x = px;
    y = py;
    k = isDel ? k - 1 : k + 1;
  }
  if (x > 0) ops.push({ kind: KEEP, count: x });
  ops.reverse();
  // Merge runs of one kind that the step-by-step walk split apart.
  const runs = [];
  for (const op of ops) {
    const last = runs[runs.length - 1];
    if (last !== undefined && last.kind === op.kind) last.count += op.count;
    else runs.push({ kind: op.kind, count: op.count });
  }
  return runs;
}

/**
 * One run of patch lines, built without a concat per line: the op, the line
 * bodies joined by "\n" + op, then the line ending. A run that reaches the
 * text's last line when the text ends without a newline ends "\n%\n" instead,
 * exactly as the reference writes such a line.
 */
function runLines(out, op, parts, start, count, total, endsNl) {
  if (count <= 0) return;
  const end = start + count;
  out.push(op + parts.slice(start, end).join('\n' + op) + (end === total && !endsNl ? '\n%\n' : '\n'));
}

/** make.fun's own patch of input { old, new }, as one string. */
export function run(input) {
  if (input === null || typeof input !== 'object' || typeof input.old !== 'string' || typeof input.new !== 'string') {
    throw new TypeError('makefun-diff: the input is { old, new }, two strings');
  }
  const mapTerm = new Map();
  const mapUnterm = new Map();
  const counter = { next: 0 };
  const a = internLines(input.old, mapTerm, mapUnterm, counter);
  const b = internLines(input.new, mapTerm, mapUnterm, counter);
  const aIds = a.ids;
  const bIds = b.ids;
  const n = aIds.length;
  const m = bIds.length;
  // The common prefix, then the common suffix of what is left.
  let prefix = 0;
  while (prefix < n && prefix < m && aIds[prefix] === bIds[prefix]) prefix++;
  let suffix = 0;
  while (suffix < n - prefix && suffix < m - prefix && aIds[n - 1 - suffix] === bIds[m - 1 - suffix]) suffix++;
  const mid = myersRuns(aIds.subarray(prefix, n - suffix), bIds.subarray(prefix, m - suffix));
  const runs = [];
  const pushRun = (kind, count) => {
    if (count <= 0) return;
    const last = runs[runs.length - 1];
    if (last !== undefined && last.kind === kind) last.count += count;
    else runs.push({ kind, count });
  };
  pushRun(KEEP, prefix);
  for (const r of mid) pushRun(r.kind, r.count);
  pushRun(KEEP, suffix);

  // The change runs: each a stretch of deletions and insertions between two
  // kept lines, at old line o and new line p.
  const changes = [];
  let o = 0;
  let p = 0;
  let deleted = 0;
  let inserted = 0;
  for (const r of runs) {
    if (r.kind === KEEP) {
      o += r.count;
      p += r.count;
      continue;
    }
    let c = changes[changes.length - 1];
    if (c === undefined || c.o + c.dels !== o || c.p + c.ins !== p) {
      c = { o, p, dels: 0, ins: 0 };
      changes.push(c);
    }
    if (r.kind === DEL) {
      c.dels += r.count;
      o += r.count;
      deleted += r.count;
    } else {
      c.ins += r.count;
      p += r.count;
      inserted += r.count;
    }
  }

  // The hunks: change runs at most 2 * CONTEXT kept lines apart share one.
  const hunks = [];
  for (const c of changes) {
    const h = hunks[hunks.length - 1];
    const prev = h !== undefined ? h[h.length - 1] : undefined;
    if (prev !== undefined && c.o - (prev.o + prev.dels) <= 2 * CONTEXT) h.push(c);
    else hunks.push([c]);
  }
  const aParts = a.parts;
  const bParts = b.parts;
  const aEndsNl = n === 0 || input.old.endsWith('\n');
  const bEndsNl = m === 0 || input.new.endsWith('\n');
  const out = [`makefun-diff/1 old=${n} new=${m} hunks=${hunks.length} deleted=${deleted} inserted=${inserted}\n`];
  for (const h of hunks) {
    const first = h[0];
    const last = h[h.length - 1];
    const oldStart = Math.max(0, first.o - CONTEXT);
    const newStart = first.p - (first.o - oldStart);
    const after = Math.min(CONTEXT, n - (last.o + last.dels));
    const oldEnd = last.o + last.dels + after;
    const newEnd = last.p + last.ins + after;
    out.push(`@ ${oldStart + 1} ${oldEnd - oldStart} ${newStart + 1} ${newEnd - newStart}\n`);
    let at = oldStart;
    for (const c of h) {
      runLines(out, '=', aParts, at, c.o - at, n, aEndsNl);
      runLines(out, '-', aParts, c.o, c.dels, n, aEndsNl);
      runLines(out, '+', bParts, c.p, c.ins, m, bEndsNl);
      at = c.o + c.dels;
    }
    runLines(out, '=', aParts, at, oldEnd - at, n, aEndsNl);
  }
  return out.join('');
}
