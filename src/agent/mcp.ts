/**
 * Genie is an ordinary MCP client of the Twiggy server: same protocol, same
 * bearer auth, same tools as Claude or Cursor. The only shortcut is that the
 * HTTP request is handed to the handler in-process.
 */
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { handleMcp } from "../mcp/handler";

export interface ToolResult {
  ok: boolean;
  data: any;
}

export type CallTool = (name: string, args?: Record<string, unknown>) => Promise<ToolResult>;

export async function connectTools(token: string, onCall: (name: string, args: unknown, result: ToolResult, ms: number) => void) {
  const client = new Client({ name: "genie", version: "1.0.0" });
  await client.connect(
    new StreamableHTTPClientTransport(new URL("http://genie.internal/mcp"), {
      fetch: (url, init) => handleMcp(new Request(url, init)),
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
    }),
  );
  const { tools } = await client.listTools();
  const call: CallTool = async (name, args = {}) => {
    const started = Date.now();
    const r = await client.callTool({ name, arguments: args });
    const text = (r.content as { text?: string }[])?.[0]?.text ?? "";
    let data: any = r.structuredContent;
    if (!data) {
      try {
        data = JSON.parse(text);
      } catch {
        data = { error: "BAD_ARGUMENTS", message: text };
      }
    }
    const result = { ok: !r.isError, data };
    onCall(name, args, result, Date.now() - started);
    return result;
  };
  return { tools, call, close: () => client.close() };
}
