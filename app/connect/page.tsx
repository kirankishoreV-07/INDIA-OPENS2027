"use client";
import { useEffect, useState } from "react";
import { api } from "../components/api";

export default function Connect() {
  const [origin, setOrigin] = useState("https://your-deployment");
  const [token, setToken] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    setOrigin(location.origin);
  }, []);
  const t = token || "YOUR_TOKEN";
  return (
    <main className="narrow stagger">
      <h1>Order from your own AI assistant</h1>
      <p>Twiggy is a remote MCP server at <code>{origin}/mcp</code> (Streamable HTTP, bearer token per user).</p>
      <button className="primary" onClick={() => api("profile/token", "POST").then((r) => setToken(r.token)).catch((e) => setError(e.message))}>Create my token</button>
      {error && <p className="bad">{error}</p>}
      {token && <><p className="muted">Shown once. It expires in 90 days.</p><pre className="code">{token}</pre></>}
      <h2>Claude Desktop</h2>
      <pre className="code">{JSON.stringify({ mcpServers: { twiggy: { command: "npx", args: ["-y", "mcp-remote", `${origin}/mcp`, "--header", `Authorization: Bearer ${t}`] } } }, null, 2)}</pre>
      <h2>Cursor</h2>
      <pre className="code">{JSON.stringify({ mcpServers: { twiggy: { url: `${origin}/mcp`, headers: { Authorization: `Bearer ${t}` } } } }, null, 2)}</pre>
      <h2>MCP Inspector</h2>
      <pre className="code">npx @modelcontextprotocol/inspector{"\n"}# Transport: Streamable HTTP · URL: {origin}/mcp · Header: Authorization: Bearer {t}</pre>
    </main>
  );
}
