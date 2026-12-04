// Node-only start-up work: tags every request with the address of its socket, and starts the scheduler.
export async function registerNode(): Promise<void> {
  const http = await import("node:http");
  const { PEER_HEADER } = await import("./server/http");
  const proto = http.Server.prototype as unknown as { emit: (event: string, ...args: unknown[]) => boolean; __wavecudoPatched?: boolean };
  if (!proto.__wavecudoPatched) {
    proto.__wavecudoPatched = true;
    const original = proto.emit;
    proto.emit = function patched(this: unknown, event: string, ...args: unknown[]): boolean {
      if (event === "request") {
        const req = args[0] as import("node:http").IncomingMessage;
        // a client can never set this header: it is removed and replaced with the socket's address
        delete req.headers[PEER_HEADER];
        req.headers[PEER_HEADER] = req.socket?.remoteAddress ?? "";
      }
      return original.call(this, event, ...args);
    };
  }

  const { startScheduler } = await import("./server/scheduler");
  startScheduler();
}
