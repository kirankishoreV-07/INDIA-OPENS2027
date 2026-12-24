import { handleMcp } from "../../src/mcp/handler";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export { handleMcp as GET, handleMcp as POST, handleMcp as DELETE };
