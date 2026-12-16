import { crearApp } from "./app.js";
import { config } from "./config.js";
import { crearLlm } from "./llm/index.js";
import { McpClient } from "./mcp-client.js";
import { AlmacenMemoria } from "./sessions.js";

const llm = await crearLlm().catch((error: Error) => {
  console.error(`[server] ${error.message}`);
  process.exit(1);
});
const mcp = new McpClient(config.mcpUrl, config.mcpToken);
const almacen = config.redisUrl
  ? new (await import("./sessions-redis.js")).AlmacenRedis(config.redisUrl, llm.nombre)
  : new AlmacenMemoria();
const app = crearApp({ llm, mcp, almacen, limites: config.limites });

const server = app.listen(config.port, config.host, (error?: Error) => {
  if (error) {
    console.error(`[server] No se pudo arrancar: ${error.message}`);
    process.exit(1);
  }
  console.log(
    `[server] http://${config.host}:${config.port} | MCP: ${config.mcpUrl} | LLM: ${llm.nombre} | Conversaciones: ${almacen.nombre}`,
  );
});

for (const senal of ["SIGINT", "SIGTERM"] as const) {
  process.once(senal, () => {
    server.close();
    void Promise.allSettled([mcp.close(), almacen.cerrar()]).finally(() => process.exit(0));
  });
}
