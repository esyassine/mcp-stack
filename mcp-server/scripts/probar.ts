/**
 * Prueba las tools sin LLM, con el servidor en marcha:
 *   npm run probar                                   lista las tools
 *   npm run probar -- saludar '{"nombre":"Ana"}'     ejecuta una
 */
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { leerConfig } from "../src/config.js";

const [nombre, json = "{}"] = process.argv.slice(2);
const cliente = new Client({ name: "probar", version: "0.1.0" });

try {
  const config = leerConfig(process.env);
  const headers: Record<string, string> = config.MCP_TOKEN ? { Authorization: `Bearer ${config.MCP_TOKEN}` } : {};
  await cliente.connect(
    new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${config.PORT}/mcp`), { requestInit: { headers } }),
  );
  if (nombre) {
    const r = await cliente.callTool({ name: nombre, arguments: JSON.parse(json) });
    for (const b of r.content as Array<{ text?: string }>) console.log(b.text);
    if (r.isError) process.exitCode = 1;
  } else {
    for (const t of (await cliente.listTools()).tools) {
      console.log(`\n${t.name}${t.annotations?.readOnlyHint ? "" : "  [MODIFICA O ENVÍA]"}\n  ${t.description}`);
      for (const [campo, e] of Object.entries(t.inputSchema.properties ?? {})) {
        const { type, description = "" } = e as { type?: string; description?: string };
        console.log(`    ${campo} (${type}${t.inputSchema.required?.includes(campo) ? "" : ", opcional"}): ${description}`);
      }
    }
  }
} catch (error) {
  console.error(`No ha funcionado: ${(error as Error).message}`);
  process.exitCode = 1;
} finally {
  await cliente.close();
}
