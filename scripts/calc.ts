// npm run calc            one calculation of the main block now
// npm run calc -- --2023  redo the 2023 replay first
// npm run calc -- --area <id>  another block (spec 6)
import { calculate } from "../src/server/calculate";
import { dataDir } from "../src/server/env";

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
