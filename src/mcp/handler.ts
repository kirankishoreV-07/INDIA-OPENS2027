import { createMcpHandler } from "mcp-handler";
import { userForToken } from "../services/auth";
import { registerTools } from "./tools";

export const bearer = (req: Request) => /^Bearer\s+(.+)$/i.exec(req.headers.get("authorization") ?? "")?.[1]?.trim();

/** Stateless Streamable HTTP. Every request is authenticated, then gets a server bound to that user. */
export async function handleMcp(req: Request): Promise<Response> {
  const user = await userForToken(bearer(req));
  if (!user) {
    return Response.json(
      { jsonrpc: "2.0", error: { code: -32001, message: "Missing or invalid bearer token. See the README: how to get a token." }, id: null },
      { status: 401, headers: { "WWW-Authenticate": 'Bearer realm="twiggy"' } },
    );
  }
  const handler = createMcpHandler((server) => registerTools(server, user), {
    serverInfo: { name: "twiggy", version: "1.0.0" },
  });
  return handler(req);
}
