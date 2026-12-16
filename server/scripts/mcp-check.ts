/** Comprueba la conexión con mcp-server y qué tools puede usar el chat. No ejecuta ninguna. */
import { config } from "../src/config.js";
import { McpClient } from "../src/mcp-client.js";
import { toolPermitida } from "../src/tool-policy.js";

const mcp = new McpClient(config.mcpUrl, config.mcpToken);
try {
  console.log(`Tools en ${config.mcpUrl}:`);
  for (const t of await mcp.listTools()) {
    console.log(`  ${toolPermitida(t) ? "[chat]     " : "[bloqueada]"} ${t.name}`);
  }
} catch (error) {
  console.error(`No se pudo hablar con el MCP server: ${(error as Error).message}`);
  process.exitCode = 1;
} finally {
  await mcp.close();
}
