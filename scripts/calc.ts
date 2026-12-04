// npm run calc            one calculation of the main block now
// npm run calc -- --2023  redo the 2023 replay first
// npm run calc -- --area <id>  another block that was requested (POST /api/areas); it is registered here when missing
import { calculate } from "../src/server/calculate";
import { dataDir } from "../src/server/env";
import { findArea, requestArea } from "../src/server/areas/registry";
import { blockBounds, blockOffsets } from "../src/model/blocks";

function parseArgs(argv: string[]): { area?: string; redo2023: boolean } {
  let area: string | undefined;
  let redo2023 = false;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--2023") redo2023 = true;
    else if (argv[i] === "--area") area = argv[++i];
    else throw new Error(`Opción desconocida: ${argv[i]}`);
  }
  return { area, redo2023 };
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  if (args.area && args.area !== "b0_0" && !findArea(args.area)) {
    // a block named by hand: register it as if it had been requested at its center
    const offsets = blockOffsets(args.area);
    if (!offsets) throw new Error(`Bloque no válido: ${args.area} (ejemplo: b1_0).`);
    const b = blockBounds(offsets.east, offsets.south);
    const outcome = requestArea((b.north + b.south) / 2, (b.west + b.east) / 2);
    if (!outcome.ok) throw new Error(outcome.message);
  }
  const started = Date.now();
  const { summary, replayWasRun, weatherNote } = await calculate({ areaId: args.area, redo2023: args.redo2023, by: "calc" });
  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  if (weatherNote) console.warn(weatherNote);
  const m = summary.measurement;
  console.log(
    [
      `calc ${summary.area.id} ${summary.today} (week ${summary.epiWeek.week})`,
      `${seconds} s${replayWasRun ? " (with the 2023 replay)" : ""}`,
      `worst balance error ${(summary.calculation.worstBalanceError * 100).toFixed(5)} %`,
      `hits ${m.hitsAlone}/${m.judged} alone, ${m.hitsWithReports}/${m.judged} with reports`,
      `AUC ${m.basinAuc ?? "n/a"}`,
      `summary in ${dataDir()}`,
    ].join(" | "),
  );
}

main().catch((error: unknown) => {
  console.error(`calc failed: ${(error as Error).message}`);
  process.exit(1);
});
