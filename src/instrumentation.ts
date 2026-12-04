// Runs once when the server starts. The work itself is in instrumentation-node.ts, which only the Node.js runtime loads.
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { registerNode } = await import("./instrumentation-node");
    await registerNode();
  }
}
