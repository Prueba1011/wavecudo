"use client";
// The AI agents page (BRIEF.md section 6): a live client of the MCP server at /api/agents.
// Every number on it comes from real tool calls; the example answer is a template over the returned fields.
import { useCallback, useEffect, useState } from "react";
import { useT } from "../i18n/provider";
import type { Key } from "../i18n/dictionary";
import { longDate } from "../lib/format";
import { callTool, MCP_PATH, notify, PAGE_PROTOCOL, request, send, signature, type ToolInfo } from "./mcp-client";

interface Priorities {
  date: string;
  cityMosquitoPeak: string | null;
  zones: { zone: string; referencePlace: string | null; district: string | null; levelText: string; action: string }[];
  confidence: string;
}

interface Accuracy {
  hits: { alone: number; withEarlierReports: number; judged: number };
  whereItFails: string[];
}

type Connection =
  | { phase: "connecting" }
  | { phase: "connected"; name: string; version: string; protocol: string; tools: ToolInfo[] }
  | { phase: "failed"; reason: string };

type Example =
  | { phase: "loading" }
  | { phase: "ready"; calls: string[]; priorities: Priorities; accuracy: Accuracy }
  | { phase: "failed"; reason: string };

const EXAMPLE_INPUT: Record<string, Record<string, unknown>> = {
  zone_forecast: { zone: "C4" },
  weekly_priorities: { limit: 5 },
  places_at_risk: { type: "school", limit: 5 },
  recent_reports: { days: 3 },
  model_accuracy: {},
  sources: {},
};

const tryMessage = (tool: string, idioma: string): string =>
  JSON.stringify(
    { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: tool, arguments: { ...(EXAMPLE_INPUT[tool] ?? {}), idioma } } },
    null,
    2,
  );

export function AgentsClient({ stdioPath }: { stdioPath: string }) {
  const { t, lang } = useT();
  const [connection, setConnection] = useState<Connection>({ phase: "connecting" });
  const [example, setExample] = useState<Example>({ phase: "loading" });
  const [origin, setOrigin] = useState("");

  useEffect(() => setOrigin(window.location.origin), []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const init = await request<{ protocolVersion: string; serverInfo: { name: string; version: string } }>("initialize", {
          protocolVersion: PAGE_PROTOCOL,
          capabilities: {},
          clientInfo: { name: "wavecudo-agents-page", version: "0.2.0" },
        });
        await notify("notifications/initialized");
        const list = await request<{ tools: ToolInfo[] }>("tools/list");
        if (!cancelled) {
          setConnection({
            phase: "connected",
            name: init.result.serverInfo.name,
            version: init.result.serverInfo.version,
            protocol: init.result.protocolVersion,
            tools: list.result.tools,
          });
        }
      } catch (error) {
        if (!cancelled) setConnection({ phase: "failed", reason: (error as Error).message });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setExample({ phase: "loading" });
    (async () => {
      try {
        const [priorities, accuracy] = await Promise.all([
          callTool<Priorities>("weekly_priorities", { limit: 3, idioma: lang }),
          callTool<Accuracy>("model_accuracy", { idioma: lang }),
        ]);
        if (!cancelled) {
          setExample({
            phase: "ready",
            calls: [`weekly_priorities({"limit":3})`, `model_accuracy({})`],
            priorities: priorities.data,
            accuracy: accuracy.data,
          });
        }
      } catch (error) {
        if (!cancelled) setExample({ phase: "failed", reason: (error as Error).message });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [lang]);

  const httpAddress = `${origin}${MCP_PATH}`;
  const stdioConfig = JSON.stringify({ mcpServers: { wavecudo: { command: "node", args: [stdioPath] } } }, null, 2);

  return (
    <div data-testid="agents-page" data-state={connection.phase}>
      <h1>{t("agents.title")}</h1>
      <div className="card">
        <p>{t("agents.intro")}</p>
        <p className="agents-connection" data-testid="agents-connection">
          {connection.phase === "connected" ? (
            <>
              <span className="chip ok">{t("agents.connected")}</span>{" "}
              <code>
                {t("agents.connection", {
                  name: connection.name,
                  version: connection.version,
                  protocol: connection.protocol,
                  n: connection.tools.length,
                })}
              </code>
            </>
          ) : connection.phase === "failed" ? (
            <>
              <span className="chip high">{t("agents.notConnected")}</span> {t("agents.unreachable")}
            </>
          ) : (
            t("agents.connecting")
          )}
        </p>
        <p className="muted small">{t("agents.live")}</p>
      </div>

      <h2 className="section-title">{t("agents.example")}</h2>
      <div className="card agents-chat" data-testid="agents-example" data-state={example.phase}>
        <p className="agents-msg agents-user">{t("agents.question")}</p>
        {example.phase === "ready" ? <ExampleAnswer example={example} /> : null}
        {example.phase === "loading" ? <p className="muted">{t("common.loading")}</p> : null}
        {example.phase === "failed" ? <p className="muted">{t("agents.example.failed")}</p> : null}
        <p className="muted small">{t("agents.example.note")}</p>
      </div>

      <h2 className="section-title">{t("agents.tools")}</h2>
      {connection.phase === "connected" ? (
        <ToolsAndTry tools={connection.tools} />
      ) : (
        <p className="muted">{connection.phase === "failed" ? t("agents.unreachable") : t("common.loading")}</p>
      )}

      <h2 className="section-title">{t("agents.connect")}</h2>
      <div className="card" data-testid="agents-connect">
        <p>{t("agents.connect.stdio")}</p>
        <pre className="agents-code">{stdioConfig}</pre>
        <p>{t("agents.connect.http")}</p>
        <pre className="agents-code" data-testid="agents-http-address">{httpAddress}</pre>
        <p className="muted small">{t("agents.connect.readonly")}</p>
      </div>

      <h2 className="section-title">{t("agents.data")}</h2>
      <div className="card" data-testid="agents-data">
        <ul className="agents-links">
          <li>
            <a href="/data/summary/b0_0" target="_blank" rel="noreferrer">
              /data/summary/b0_0
            </a>{" "}
            · {t("agents.data.summary")}
          </li>
          <li>
            <a href="/api/reports" target="_blank" rel="noreferrer">
              /api/reports
            </a>{" "}
            · {t("agents.data.reports")}
          </li>
          <li>
            <a href="/data/files/lugares-concurridos.geojson" target="_blank" rel="noreferrer">
              /data/files/lugares-concurridos.geojson
            </a>{" "}
            · {t("agents.data.places")}
          </li>
          <li>
            <a href="/data/files/dengue-distritos-2026.geojson" target="_blank" rel="noreferrer">
              /data/files/dengue-distritos-2026.geojson
            </a>{" "}
            · {t("agents.data.dengue")}
          </li>
        </ul>
        <p className="muted small">{t("agents.data.license")}</p>
      </div>
    </div>
  );
}

function ExampleAnswer({ example: ex }: { example: Extract<Example, { phase: "ready" }> }) {
  const { t, lang } = useT();
  const p = ex.priorities;
  const a = ex.accuracy;
  const zones = p.zones
    .map((z) =>
      t("agents.answer.zone", {
        zone: z.zone,
        place: z.referencePlace ?? "–",
        district: z.district ?? "–",
        level: z.levelText,
        action: z.action.charAt(0).toLowerCase() + z.action.slice(1),
      }),
    )
    .join("; ");
  return (
    <div className="agents-msg agents-assistant" data-testid="agents-answer">
      <p className="agents-calls">
        <code>→ {ex.calls.join(" · ")}</code>
      </p>
      <p>
        {t("agents.answer.top", { date: longDate(p.date, lang), zones })}{" "}
        {p.cityMosquitoPeak ? t("agents.answer.peak", { peak: longDate(p.cityMosquitoPeak, lang) }) : null}
      </p>
      <p>
        {t("agents.answer.reliable", { alone: a.hits.alone, with: a.hits.withEarlierReports, judged: a.hits.judged })}{" "}
        {t("agents.answer.fails", { fails: a.whereItFails[0] ?? "" })}
      </p>
    </div>
  );
}

function ToolsAndTry({ tools }: { tools: ToolInfo[] }) {
  const { t, lang } = useT();
  const [chosen, setChosen] = useState(tools[0]?.name ?? "zone_forecast");
  const [input, setInput] = useState(() => tryMessage(tools[0]?.name ?? "zone_forecast", lang));
  const [sent, setSent] = useState<string>("");
  const [output, setOutput] = useState<string>("");
  const [running, setRunning] = useState(false);

  const choose = (name: string) => {
    setChosen(name);
    setInput(tryMessage(name, lang));
    setSent("");
    setOutput("");
  };

  const run = useCallback(async () => {
    let message: unknown;
    try {
      message = JSON.parse(input);
    } catch {
      setSent("");
      setOutput(t("agents.try.invalid"));
      return;
    }
    setRunning(true);
    setSent(JSON.stringify(message, null, 2));
    try {
      const exchange = await send(message);
      setOutput(exchange.response === null ? `HTTP ${exchange.status}` : JSON.stringify(exchange.response, null, 2));
    } catch {
      setOutput(t("agents.unreachable"));
    } finally {
      setRunning(false);
    }
  }, [input, t]);

  return (
    <div className="agents-tools">
      <ul className="agents-tool-list" data-testid="agents-tool-list">
        {tools.map((tool) => (
          <li key={tool.name}>
            <button
              type="button"
              className={`agents-tool${tool.name === chosen ? " active" : ""}`}
              aria-pressed={tool.name === chosen}
              onClick={() => choose(tool.name)}
              data-testid={`agents-tool-${tool.name}`}
            >
              <code className="agents-tool-name">{tool.name}</code>
              <span>{t(`agents.tool.${tool.name}` as Key)}</span>
              <code className="muted small">{signature(tool)}</code>
            </button>
          </li>
        ))}
      </ul>
      <div className="card agents-try" data-testid="agents-try">
        <label htmlFor="agents-input" className="card-title">
          {t("agents.try")} · <code>{chosen}</code>
        </label>
        <p className="muted small">{t("agents.try.input")}</p>
        <textarea id="agents-input" className="agents-input" rows={9} value={input} onChange={(e) => setInput(e.target.value)} spellCheck={false} />
        <button type="button" className="btn" onClick={run} disabled={running} data-testid="agents-run">
          {running ? t("common.sending") : t("agents.try.run")}
        </button>
        {sent ? (
          <>
            <p className="muted small">{t("agents.try.sent")}</p>
            <pre className="agents-code" data-testid="agents-sent">{sent}</pre>
          </>
        ) : null}
        {output ? (
          <>
            <p className="muted small">{t("agents.try.response")}</p>
            <pre className="agents-code agents-response" data-testid="agents-response">{output}</pre>
          </>
        ) : null}
      </div>
    </div>
  );
}
