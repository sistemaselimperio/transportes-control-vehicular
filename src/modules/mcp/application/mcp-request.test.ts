import { McpServer } from "@modelcontextprotocol/server";
import { describe, expect, it, vi } from "vitest";
import * as z from "zod";
import { handleMcpRequest, type WriteSignals } from "./mcp-request";

/** A server whose write only finishes after a while, as a database write does. */
const serverFor = (order: string[], delay = 10) => (signals: WriteSignals) => {
  const server = new McpServer({ name: "probe", version: "1" });
  const tool = (name: string, writes: boolean) =>
    server.registerTool(name, { inputSchema: z.object({}) }, async () => {
      const work = (async () => {
        await new Promise((resolve) => setTimeout(resolve, delay));
        order.push(name);
        if (writes) signals.changed();
      })();
      await (writes ? signals.track(work) : work);
      return { content: [{ type: "text" as const, text: name }] };
    });
  tool("write", true);
  tool("read", false);
  return server;
};

const request = (method: string, params: Record<string, unknown> = {}) =>
  new Request("http://localhost/api/mcp", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });

describe("handleMcpRequest", () => {
  it("invalidates once, after the write finished and before the response is returned", async () => {
    const order: string[] = [];
    const response = await handleMcpRequest(request("tools/call", { name: "write", arguments: {} }), serverFor(order), () => order.push("invalidate"));
    expect(order).toEqual(["write", "invalidate"]);
    expect(response.status).toBe(200);
    expect(await response.text()).toContain('"text":"write"');
  });

  it("does not invalidate when nothing was written", async () => {
    const invalidate = vi.fn();
    await (await handleMcpRequest(request("tools/call", { name: "read", arguments: {} }), serverFor([]), invalidate)).text();
    await (await handleMcpRequest(request("tools/list"), serverFor([]), invalidate)).text();
    expect(invalidate).not.toHaveBeenCalled();
  });

  it("waits for a write still running when the client goes away, then invalidates", async () => {
    const order: string[] = [];
    const controller = new AbortController();
    const call = new Request(request("tools/call", { name: "write", arguments: {} }), { signal: controller.signal });
    setTimeout(() => controller.abort(), 5);
    await handleMcpRequest(call, serverFor(order, 50), () => order.push("invalidate")).catch(() => undefined);
    expect(order).toEqual(["write", "invalidate"]);
  });

  it("still answers when the invalidation fails: the write is already saved", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const response = await handleMcpRequest(request("tools/call", { name: "write", arguments: {} }), serverFor([]), () => {
      throw new Error("cache");
    });
    expect(await response.text()).toContain('"text":"write"');
    log.mockRestore();
  });
});
