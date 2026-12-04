/// <reference types="@webgpu/types" />
// The WebGPU water engine: the scheme of src/model/water.ts in a WGSL compute shader (BRIEF.md section 4 and 13).
// It runs the whole weather record on the GPU and reads the results back once, when the season ends.
// What the CPU does in double precision (the sums of the mass balance) is summed here per workgroup in single
// precision on the GPU and added up in double precision after the readback.
import { planSeason, BALANCE_LIMIT } from "../model/sim-season";
import { SUBSTEPS_PER_DAY, SUBSTEPS_PER_HOUR, WaterEngine } from "../model/water";
import type { BalanceTotals, SeasonResult } from "../model/types";
import type { DayResults, RunRequest, WaterEngineApi } from "./engine";
import { waterShader, WORKGROUP } from "./water.wgsl";

const UNIFORM_STRIDE = 256;
const BYTES = 4;

type Access = "rw" | "ro" | "uniform";
const KERNELS: Record<string, [number, Access][]> = {
  flows: [[0, "rw"], [2, "rw"], [3, "rw"], [4, "ro"], [7, "rw"], [12, "uniform"]],
  update: [[0, "rw"], [1, "rw"], [2, "rw"], [5, "ro"], [6, "ro"], [7, "rw"], [12, "uniform"]],
  floors: [[0, "rw"], [1, "rw"], [8, "ro"], [10, "rw"], [13, "uniform"]],
  capture: [[0, "rw"], [1, "rw"], [8, "ro"], [9, "rw"], [13, "uniform"]],
  sets: [[0, "rw"], [1, "rw"], [8, "ro"], [10, "rw"], [13, "uniform"]],
  endday: [[0, "rw"], [11, "rw"], [13, "uniform"]],
};

interface Kernel {
  pipeline: GPUComputePipeline;
  layout: GPUBindGroupLayout;
}

/** An entry of the corrections list, 16 bytes: a cell, a depth, the highest depth, and the report's index. */
interface Entries {
  buffer: Float32Array;
  view: DataView;
  count: number;
}

export class GpuEngine implements WaterEngineApi {
  readonly kind = "gpu" as const;

  private constructor(private readonly device: GPUDevice) {}

  /** Opens the GPU. Rejects when the browser has no WebGPU or no adapter. */
  static async create(): Promise<GpuEngine> {
    const gpu = (navigator as Navigator & { gpu?: GPU }).gpu;
    if (!gpu) throw new Error("WebGPU no está disponible.");
    const adapter = await gpu.requestAdapter();
    if (!adapter) throw new Error("No hay una tarjeta gráfica disponible para WebGPU.");
    const device = await adapter.requestDevice();
    return new GpuEngine(device);
  }

  dispose(): void {
    this.device.destroy();
  }

  async run(request: RunRequest, onProgress?: (done: number, total: number) => void): Promise<DayResults> {
    const started = performance.now();
    const { device } = this;
    const plan = planSeason({ terrain: request.terrain, weather: request.weather, pumps: request.pumps, reports: request.reports });
    const { columns, rows, dates } = plan;
    const cells = columns * rows;
    const days = dates.length;
    const groups = Math.ceil(cells / WORKGROUP);

    // ---- tables the CPU engine also builds: the mirrored terrain differences
    const dzTable = new WaterEngine(plan.smooth, columns, rows, plan.river).flowDifferences();
    const river = Uint32Array.from(plan.river);

    // ---- pump shares: one set per distinct array (set 0 is "no pumps")
    const sets: (Float32Array | null)[] = [null];
    const setOfDay: number[] = plan.pumpShares.map((shares) => {
      if (!shares) return 0;
      let i = sets.indexOf(shares);
      if (i < 0) {
        sets.push(shares);
        i = sets.length - 1;
      }
      return i;
    });
    const pumpTable = new Float32Array(sets.length * cells);
    sets.forEach((s, i) => s && pumpTable.set(s, i * cells));

    // ---- per-substep parameters (rain, loss, day, pump set), read with a dynamic offset
    const substepsPerDay = SUBSTEPS_PER_DAY;
    const params = new ArrayBuffer(days * substepsPerDay * UNIFORM_STRIDE);
    const pview = new DataView(params);
    const rainTotals = new Float64Array(days);
    for (let d = 0; d < days; d++) {
      const loss = Math.fround(plan.lossPerSubstep[d]);
      let rainOfDay = 0;
      for (let h = 0; h < 24; h++) {
        const rain = Math.fround(plan.rainPerSubstep[d * 24 + h]);
        rainOfDay += rain * SUBSTEPS_PER_HOUR * cells;
        for (let s = 0; s < SUBSTEPS_PER_HOUR; s++) {
          const at = (d * substepsPerDay + h * SUBSTEPS_PER_HOUR + s) * UNIFORM_STRIDE;
          pview.setFloat32(at, rain, true);
          pview.setFloat32(at + 4, loss, true);
          pview.setUint32(at + 8, d, true);
          pview.setUint32(at + 12, setOfDay[d], true);
        }
      }
      rainTotals[d] = rainOfDay;
    }

    // ---- corrections: floors, captures and sets for each day
    const floorEntries: Entries[] = [];
    const captureEntries: Entries[] = [];
    const setEntries: Entries[] = [];
    const reportOrder: { id: string; day: number; cell: number; depth: number; area: number[] }[] = [];
    for (let d = 0; d < days; d++) {
      const correction = plan.corrections[d];
      const floors: { cell: number; value: number }[] = [];
      if (correction?.floor) for (let q = 0; q < cells; q++) if (correction.floor[q] > 0) floors.push({ cell: q, value: correction.floor[q] });
      floorEntries.push(pack(floors.map((f) => ({ cell: f.cell, value: f.value, maxv: 0, idx: 0 }))));
      const caps: { cell: number; value: number; maxv: number; idx: number }[] = [];
      const finals = new Map<number, { value: number; maxv: number }>();
      for (const r of correction?.reports ?? []) {
        const idx = reportOrder.length;
        reportOrder.push({ id: r.id, day: d, cell: r.cell, depth: Math.fround(r.depthM), area: r.area });
        caps.push({ cell: r.cell, value: 0, maxv: 0, idx });
        const depth = Math.fround(r.depthM);
        for (const q of r.area) {
          const before = finals.get(q);
          finals.set(q, { value: depth, maxv: before ? Math.max(before.maxv, depth) : depth });
        }
      }
      captureEntries.push(pack(caps));
      setEntries.push(pack([...finals].map(([cell, f]) => ({ cell, value: f.value, maxv: f.maxv, idx: 0 }))));
    }
    // one buffer holds all lists; each day's lists sit at an offset (in entries)
    const all = [...floorEntries, ...captureEntries, ...setEntries];
    const totalEntries = all.reduce((s, e) => s + e.count, 0);
    const entryData = new ArrayBuffer(Math.max(1, totalEntries) * 16);
    const entryBytes = new Uint8Array(entryData);
    const offsets = new Map<Entries, number>();
    let cursor = 0;
    for (const e of all) {
      offsets.set(e, cursor);
      entryBytes.set(new Uint8Array(e.buffer.buffer, 0, e.count * 16), cursor * 16);
      cursor += e.count;
    }
    const corrParams = new ArrayBuffer(days * 3 * UNIFORM_STRIDE);
    const cview = new DataView(corrParams);
    const kinds = [floorEntries, captureEntries, setEntries];
    for (let d = 0; d < days; d++) {
      kinds.forEach((list, k) => {
        const e = list[d];
        const at = (d * 3 + k) * UNIFORM_STRIDE;
        cview.setUint32(at, offsets.get(e)!, true);
        cview.setUint32(at + 4, e.count, true);
        cview.setUint32(at + 8, d, true);
      });
    }

    // ---- buffers
    const bytes = cells * BYTES;
    const storage = (size: number, extra = 0) => device.createBuffer({ size: Math.max(16, size), usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC | extra });
    const upload = (data: ArrayBufferView | ArrayBuffer, usage: number) => {
      const size = Math.max(16, Math.ceil(data.byteLength / 4) * 4);
      const buffer = device.createBuffer({ size, usage: usage | GPUBufferUsage.COPY_DST });
      device.queue.writeBuffer(buffer, 0, data as GPUAllowSharedBufferSource);
      return buffer;
    };
    const w = storage(bytes);
    const mx = storage(bytes);
    const fx = storage(bytes * 4);
    const outd = storage(bytes);
    const dz = upload(dzTable, GPUBufferUsage.STORAGE);
    const pump = upload(pumpTable, GPUBufferUsage.STORAGE);
    const riverBuffer = upload(river, GPUBufferUsage.STORAGE);
    const acc = storage(days * groups * 4 * BYTES);
    const entriesBuffer = upload(entryData, GPUBufferUsage.STORAGE);
    const cap = storage(Math.max(1, reportOrder.length) * 2 * BYTES);
    const corr = storage(days * 2 * BYTES);
    const terr = storage(days * groups * BYTES);
    const paramsBuffer = upload(params, GPUBufferUsage.UNIFORM);
    const corrBuffer = upload(corrParams, GPUBufferUsage.UNIFORM);
    const endBuf = storage(days * bytes);
    const maxBuf = storage(days * bytes);
    const outBuf = storage(days * bytes);
    const resources: Record<number, GPUBuffer> = { 0: w, 1: mx, 2: fx, 3: outd, 4: dz, 5: pump, 6: riverBuffer, 7: acc, 8: entriesBuffer, 9: cap, 10: corr, 11: terr, 12: paramsBuffer, 13: corrBuffer };

    // ---- pipelines
    const module = device.createShaderModule({ code: waterShader(columns, rows) });
    const kernels: Record<string, Kernel> = {};
    const groupsOf: Record<string, GPUBindGroup> = {};
    for (const [name, bindings] of Object.entries(KERNELS)) {
      const layout = device.createBindGroupLayout({
        entries: bindings.map(([binding, access]) => ({
          binding,
          visibility: GPUShaderStage.COMPUTE,
          buffer:
            access === "uniform"
              ? { type: "uniform" as const, hasDynamicOffset: true, minBindingSize: 16 }
              : { type: access === "ro" ? ("read-only-storage" as const) : ("storage" as const) },
        })),
      });
      const pipeline = device.createComputePipeline({
        layout: device.createPipelineLayout({ bindGroupLayouts: [layout] }),
        compute: { module, entryPoint: name },
      });
      kernels[name] = { pipeline, layout };
      groupsOf[name] = device.createBindGroup({
        layout,
        entries: bindings.map(([binding, access]) => ({
          binding,
          resource: access === "uniform" ? { buffer: resources[binding], size: 16 } : { buffer: resources[binding] },
        })),
      });
    }

    // ---- the season, one command buffer per day
    for (let d = 0; d < days; d++) {
      const encoder = device.createCommandEncoder();
      encoder.copyBufferToBuffer(w, 0, mx, 0, bytes);
      encoder.clearBuffer(outd);
      const pass = encoder.beginComputePass();
      for (let s = 0; s < substepsPerDay; s++) {
        const offset = (d * substepsPerDay + s) * UNIFORM_STRIDE;
        pass.setPipeline(kernels.flows.pipeline);
        pass.setBindGroup(0, groupsOf.flows, [offset]);
        pass.dispatchWorkgroups(groups);
        pass.setPipeline(kernels.update.pipeline);
        pass.setBindGroup(0, groupsOf.update, [offset]);
        pass.dispatchWorkgroups(groups);
      }
      const names = ["floors", "capture", "sets"] as const;
      names.forEach((name, k) => {
        if (kinds[k][d].count === 0) return;
        pass.setPipeline(kernels[name].pipeline);
        pass.setBindGroup(0, groupsOf[name], [(d * 3 + k) * UNIFORM_STRIDE]);
        pass.dispatchWorkgroups(1);
      });
      pass.setPipeline(kernels.endday.pipeline);
      pass.setBindGroup(0, groupsOf.endday, [(d * 3) * UNIFORM_STRIDE]);
      pass.dispatchWorkgroups(groups);
      pass.end();
      encoder.copyBufferToBuffer(w, 0, endBuf, d * bytes, bytes);
      encoder.copyBufferToBuffer(mx, 0, maxBuf, d * bytes, bytes);
      encoder.copyBufferToBuffer(outd, 0, outBuf, d * bytes, bytes);
      device.queue.submit([encoder.finish()]);
      if (d % 6 === 5) {
        await device.queue.onSubmittedWorkDone();
        onProgress?.(d + 1, days);
      }
    }

    // ---- read everything back once
    const read = async (buffer: GPUBuffer, size: number): Promise<ArrayBuffer> => {
      const staging = device.createBuffer({ size: Math.max(16, size), usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
      const encoder = device.createCommandEncoder();
      encoder.copyBufferToBuffer(buffer, 0, staging, 0, Math.max(16, size));
      device.queue.submit([encoder.finish()]);
      await staging.mapAsync(GPUMapMode.READ);
      const copy = staging.getMappedRange().slice(0);
      staging.unmap();
      staging.destroy();
      return copy;
    };
    const endAll = new Float32Array(await read(endBuf, days * bytes));
    const maxAll = new Float32Array(await read(maxBuf, days * bytes));
    const outAll = new Float32Array(await read(outBuf, days * bytes));
    const accAll = new Float32Array(await read(acc, days * groups * 4 * BYTES));
    const corrAll = new Float32Array(await read(corr, days * 2 * BYTES));
    const terrAll = new Float32Array(await read(terr, days * groups * BYTES));
    const capAll = new Float32Array(await read(cap, Math.max(1, reportOrder.length) * 2 * BYTES));
    for (const b of [w, mx, fx, outd, dz, pump, riverBuffer, acc, entriesBuffer, cap, corr, terr, paramsBuffer, corrBuffer, endBuf, maxBuf, outBuf]) b.destroy();

    // ---- totals in double precision, and the balance of every day
    const result: SeasonResult = {
      dates,
      columns,
      rows,
      river: plan.river,
      endDepth: [],
      maxDepth: [],
      outflow: [],
      totals: [],
      balanceError: [],
      worstBalanceError: 0,
      modelSaid: new Map(),
    };
    let rain = 0;
    let set = 0;
    let removed = 0;
    let outflow = 0;
    let losses = 0;
    let pumped = 0;
    for (let d = 0; d < days; d++) {
      rain += rainTotals[d];
      set += corrAll[d * 2];
      removed += corrAll[d * 2 + 1];
      let onTerrain = 0;
      for (let g = 0; g < groups; g++) {
        const at = (d * groups + g) * 4;
        losses += accAll[at];
        pumped += accAll[at + 1];
        outflow += accAll[at + 2] + accAll[at + 3];
        onTerrain += terrAll[d * groups + g];
      }
      const totals: BalanceTotals = { rain, set, removed, onTerrain, outflow, losses, pumped };
      const error = WaterEngine.balanceError(totals);
      if (!Number.isFinite(error) || error > BALANCE_LIMIT) {
        throw new Error(`El balance de agua falló el ${dates[d]}: error de ${(error * 100).toFixed(4)} % (el límite es 0,1 %).`);
      }
      result.endDepth.push(endAll.slice(d * cells, (d + 1) * cells));
      result.maxDepth.push(maxAll.slice(d * cells, (d + 1) * cells));
      result.outflow.push(outAll.slice(d * cells, (d + 1) * cells));
      result.totals.push(totals);
      result.balanceError.push(error);
      if (error > result.worstBalanceError) result.worstBalanceError = error;
    }

    // ---- what the model said in each report's own cell: the captured state, adjusted for earlier reports of the same day
    reportOrder.forEach((r, i) => {
      let depth = capAll[i * 2];
      let highest = capAll[i * 2 + 1];
      for (let j = i - 1; j >= 0 && reportOrder[j].day === r.day; j--) {
        if (reportOrder[j].area.includes(r.cell)) {
          depth = reportOrder[j].depth;
          highest = Math.max(highest, reportOrder[j].depth);
          break;
        }
      }
      // an earlier report may not be the last one that covered the cell: the highest depth counts all of them
      for (let j = 0; j < i && reportOrder[j].day === r.day; j++) if (reportOrder[j].area.includes(r.cell)) highest = Math.max(highest, reportOrder[j].depth);
      result.modelSaid.set(r.id, { maxCm: highest * 100, endCm: depth * 100 });
    });

    onProgress?.(days, days);
    return { ...result, engine: "gpu", runMs: performance.now() - started };
  }
}

/** Packs entries as 16 bytes each: cell (u32), value (f32), highest (f32), index (u32). */
function pack(list: { cell: number; value: number; maxv: number; idx: number }[]): Entries {
  const buffer = new Float32Array(Math.max(1, list.length) * 4);
  const view = new DataView(buffer.buffer);
  list.forEach((e, i) => {
    view.setUint32(i * 16, e.cell, true);
    view.setFloat32(i * 16 + 4, e.value, true);
    view.setFloat32(i * 16 + 8, e.maxv, true);
    view.setUint32(i * 16 + 12, e.idx, true);
  });
  return { buffer, view, count: list.length };
}
