// The WGSL source of the water scheme (BRIEF.md section 4 "Water"), the same steps in the same order as src/model/water.ts:
// flows from the state at the start of the substep, then rain, losses, pumps and river. State is f32.
// Flow toward a neighbor comes from the terrain difference plus the water difference, never from a large sum.
// Outside the grid the terrain is mirrored (the table `dz` is built on the CPU) and the water depth equals the edge cell's.

export const WORKGROUP = 256;

export function waterShader(columns: number, rows: number): string {
  const cells = columns * rows;
  const groups = Math.ceil(cells / WORKGROUP);
  return /* wgsl */ `
const COLS: u32 = ${columns}u;
const ROWS: u32 = ${rows}u;
const CELLS: u32 = ${cells}u;
const GROUPS: u32 = ${groups}u;
const FLOW: f32 = 0.2;

struct Params { rain: f32, loss: f32, day: u32, pump: u32 };
struct CorrParams { offset: u32, count: u32, day: u32, pad: u32 };
struct Entry { cell: u32, value: f32, maxv: f32, idx: u32 };

@group(0) @binding(0) var<storage, read_write> w: array<f32>;
@group(0) @binding(1) var<storage, read_write> mx: array<f32>;
@group(0) @binding(2) var<storage, read_write> fx: array<f32>;
@group(0) @binding(3) var<storage, read_write> outd: array<f32>;
@group(0) @binding(4) var<storage, read> dz: array<f32>;
@group(0) @binding(5) var<storage, read> pump: array<f32>;
@group(0) @binding(6) var<storage, read> river: array<u32>;
@group(0) @binding(7) var<storage, read_write> acc: array<f32>;
@group(0) @binding(8) var<storage, read> entries: array<Entry>;
@group(0) @binding(9) var<storage, read_write> cap: array<f32>;
@group(0) @binding(10) var<storage, read_write> corr: array<f32>;
@group(0) @binding(11) var<storage, read_write> terr: array<f32>;
@group(0) @binding(12) var<uniform> P: Params;
@group(0) @binding(13) var<uniform> CP: CorrParams;

var<workgroup> s0: array<f32, ${WORKGROUP}>;
var<workgroup> s1: array<f32, ${WORKGROUP}>;
var<workgroup> s2: array<f32, ${WORKGROUP}>;

// sums s0, s1 and s2 over the workgroup into index 0
fn reduce3(lid: u32) {
  var stride: u32 = ${WORKGROUP / 2}u;
  loop {
    if (stride == 0u) { break; }
    workgroupBarrier();
    if (lid < stride) {
      s0[lid] = s0[lid] + s0[lid + stride];
      s1[lid] = s1[lid] + s1[lid + stride];
      s2[lid] = s2[lid] + s2[lid + stride];
    }
    stride = stride / 2u;
  }
  workgroupBarrier();
}

// 1. flows, from the water at the start of the substep
@compute @workgroup_size(${WORKGROUP})
fn flows(@builtin(global_invocation_id) gid: vec3<u32>, @builtin(local_invocation_index) lid: u32, @builtin(workgroup_id) wid: vec3<u32>) {
  let c = gid.x;
  var edge: f32 = 0.0;
  if (c < CELLS) {
    let col = c % COLS;
    let row = c / COLS;
    let wi = w[c];
    var f0: f32 = 0.0;
    var f1: f32 = 0.0;
    var f2: f32 = 0.0;
    var f3: f32 = 0.0;
    if (wi > 0.0) {
      let wE = select(w[min(c + 1u, CELLS - 1u)], wi, col == COLS - 1u);
      let wW = select(w[max(c, 1u) - 1u], wi, col == 0u);
      let wS = select(w[min(c + COLS, CELLS - 1u)], wi, row == ROWS - 1u);
      let wN = select(w[max(c, COLS) - COLS], wi, row == 0u);
      let d0 = dz[c * 4u] + (wi - wE);
      let d1 = dz[c * 4u + 1u] + (wi - wW);
      let d2 = dz[c * 4u + 2u] + (wi - wS);
      let d3 = dz[c * 4u + 3u] + (wi - wN);
      f0 = select(0.0, FLOW * d0, d0 > 0.0);
      f1 = select(0.0, FLOW * d1, d1 > 0.0);
      f2 = select(0.0, FLOW * d2, d2 > 0.0);
      f3 = select(0.0, FLOW * d3, d3 > 0.0);
      var total = f0 + f1 + f2 + f3;
      if (total > wi) {
        let s = wi / total;
        f0 = f0 * s;
        f1 = f1 * s;
        f2 = f2 * s;
        f3 = f3 * s;
        total = wi;
      }
      outd[c] = outd[c] + total;
      if (col == COLS - 1u) { edge = edge + f0; }
      if (col == 0u) { edge = edge + f1; }
      if (row == ROWS - 1u) { edge = edge + f2; }
      if (row == 0u) { edge = edge + f3; }
    }
    fx[c * 4u] = f0;
    fx[c * 4u + 1u] = f1;
    fx[c * 4u + 2u] = f2;
    fx[c * 4u + 3u] = f3;
  }
  s0[lid] = edge;
  s1[lid] = 0.0;
  s2[lid] = 0.0;
  reduce3(lid);
  if (lid == 0u) {
    let at = (P.day * GROUPS + wid.x) * 4u + 3u;
    acc[at] = acc[at] + s0[0];
  }
}

// 2 to 5. rain, losses, pumps and river, cell by cell on the flowed state
@compute @workgroup_size(${WORKGROUP})
fn update(@builtin(global_invocation_id) gid: vec3<u32>, @builtin(local_invocation_index) lid: u32, @builtin(workgroup_id) wid: vec3<u32>) {
  let c = gid.x;
  var lossSum: f32 = 0.0;
  var pumpSum: f32 = 0.0;
  var riverSum: f32 = 0.0;
  if (c < CELLS) {
    let col = c % COLS;
    let row = c / COLS;
    let outTotal = fx[c * 4u] + fx[c * 4u + 1u] + fx[c * 4u + 2u] + fx[c * 4u + 3u];
    var inflow: f32 = 0.0;
    if (col > 0u) { inflow = inflow + fx[(c - 1u) * 4u]; }
    if (col < COLS - 1u) { inflow = inflow + fx[(c + 1u) * 4u + 1u]; }
    if (row > 0u) { inflow = inflow + fx[(c - COLS) * 4u + 2u]; }
    if (row < ROWS - 1u) { inflow = inflow + fx[(c + COLS) * 4u + 3u]; }
    var v = w[c] - outTotal + inflow + P.rain;
    v = max(v, 0.0);
    let loss = min(P.loss, v);
    v = v - loss;
    lossSum = loss;
    let share = pump[P.pump * CELLS + c];
    if (share > 0.0) {
      let take = min(share, v);
      v = v - take;
      pumpSum = take;
    }
    if (river[c] == 1u) {
      riverSum = v;
      v = 0.0;
    }
    w[c] = v;
    mx[c] = max(mx[c], v);
  }
  s0[lid] = lossSum;
  s1[lid] = pumpSum;
  s2[lid] = riverSum;
  reduce3(lid);
  if (lid == 0u) {
    let at = (P.day * GROUPS + wid.x) * 4u;
    acc[at] = acc[at] + s0[0];
    acc[at + 1u] = acc[at + 1u] + s1[0];
    acc[at + 2u] = acc[at + 2u] + s2[0];
  }
}

// end of day, corrections: persistence minimums (a cell below its minimum is set to it)
@compute @workgroup_size(${WORKGROUP})
fn floors(@builtin(local_invocation_index) lid: u32) {
  var setSum: f32 = 0.0;
  for (var i = lid; i < CP.count; i = i + ${WORKGROUP}u) {
    let e = entries[CP.offset + i];
    let before = w[e.cell];
    if (e.value > 0.0 && before < e.value) {
      w[e.cell] = e.value;
      if (e.value > mx[e.cell]) { mx[e.cell] = e.value; }
      setSum = setSum + (e.value - before);
    }
  }
  s0[lid] = setSum;
  s1[lid] = 0.0;
  s2[lid] = 0.0;
  reduce3(lid);
  if (lid == 0u) {
    corr[CP.day * 2u] = s0[0];
    corr[CP.day * 2u + 1u] = 0.0;
  }
}

// what the model says in each report's own cell, before the day's reports are applied
@compute @workgroup_size(${WORKGROUP})
fn capture(@builtin(local_invocation_index) lid: u32) {
  for (var i = lid; i < CP.count; i = i + ${WORKGROUP}u) {
    let e = entries[CP.offset + i];
    cap[e.idx * 2u] = w[e.cell];
    cap[e.idx * 2u + 1u] = mx[e.cell];
  }
}

// the day's reports: each cell takes the depth of the last report that covers it, and its highest depth is the largest of them
@compute @workgroup_size(${WORKGROUP})
fn sets(@builtin(local_invocation_index) lid: u32) {
  var setSum: f32 = 0.0;
  var removedSum: f32 = 0.0;
  for (var i = lid; i < CP.count; i = i + ${WORKGROUP}u) {
    let e = entries[CP.offset + i];
    let before = w[e.cell];
    w[e.cell] = e.value;
    if (e.maxv > mx[e.cell]) { mx[e.cell] = e.maxv; }
    let delta = e.value - before;
    if (delta > 0.0) { setSum = setSum + delta; } else { removedSum = removedSum - delta; }
  }
  s0[lid] = setSum;
  s1[lid] = removedSum;
  s2[lid] = 0.0;
  reduce3(lid);
  if (lid == 0u) {
    corr[CP.day * 2u] = corr[CP.day * 2u] + s0[0];
    corr[CP.day * 2u + 1u] = corr[CP.day * 2u + 1u] + s1[0];
  }
}

// the water on the terrain at the end of the day, per workgroup (added up on the CPU in double precision)
@compute @workgroup_size(${WORKGROUP})
fn endday(@builtin(global_invocation_id) gid: vec3<u32>, @builtin(local_invocation_index) lid: u32, @builtin(workgroup_id) wid: vec3<u32>) {
  var v: f32 = 0.0;
  if (gid.x < CELLS) { v = w[gid.x]; }
  s0[lid] = v;
  s1[lid] = 0.0;
  s2[lid] = 0.0;
  reduce3(lid);
  if (lid == 0u) { terr[CP.day * GROUPS + wid.x] = s0[0]; }
}
`;
}
