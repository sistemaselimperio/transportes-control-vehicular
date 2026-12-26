/**
 * Serves one MCP request and invalidates the cache after a write. A tool runs while its response streams,
 * and Next only applies the invalidations made before a Route Handler returns, so the answer of a tool call
 * is read to its end first. Other requests keep streaming: some of them never end.
 */
import { createMcpHandler, type McpServer } from "@modelcontextprotocol/server";

/** Whether the JSON-RPC message (or batch) calls a tool. Reads a copy of the body. */
async function callsATool(request: Request): Promise<boolean> {
  const body: unknown = await request.clone().json().catch(() => null);
  return [body].flat().some((message) => (message as { method?: unknown } | null)?.method === "tools/call");
}

/** How a write tells the request it changed data, and lets it wait for the write to finish. */
export interface WriteSignals {
  changed: () => void;
  track: <T>(work: Promise<T>) => Promise<T>;
}

/** The same writes, each one tracked so that the request waits for it. */
export function tracked<T extends Record<string, unknown>>(writes: T, signals: WriteSignals): T {
  return Object.fromEntries(
    Object.entries(writes).map(([name, value]) => [
      name,
      typeof value === "function" ? (...args: unknown[]) => signals.track(Promise.resolve(value(...args))) : value,
    ]),
  ) as T;
}

export async function handleMcpRequest(request: Request, serverFor: (signals: WriteSignals) => McpServer, invalidate: () => void): Promise<Response> {
  const isCall = await callsATool(request);
  let changed = false;
  const running: Promise<unknown>[] = [];
  const signals: WriteSignals = {
    changed: () => void (changed = true),
    track: (work) => {
      running.push(work);
      return work;
    },
  };
  const response = await createMcpHandler(() => serverFor(signals)).fetch(request);
  if (!isCall) return response;
  let body: ArrayBuffer;
  try {
    body = await response.arrayBuffer();
  } finally {
    // A client that goes away ends the answer early, while its write may still be saving.
    await Promise.allSettled(running);
    if (changed) {
      try {
        invalidate();
      } catch (e) {
        // The change is saved: failing the answer would make the client repeat it.
        console.error("MCP cache invalidation failed", e);
      }
    }
  }
  return new Response(body.byteLength > 0 ? body : null, response);
}
