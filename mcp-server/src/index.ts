import type { Server } from "node:http";
import { crearApp, toolsActivas } from "./app.js";
import { leerConfig } from "./config.js";
import { tools } from "./tools/index.js";

try {
  const server = arrancar();
  for (const senal of ["SIGINT", "SIGTERM"] as const) {
    process.once(senal, () => server.close(() => process.exit(0)));
  }
} catch (error) {
  salir(error as Error);
}

function arrancar(): Server {
  const config = leerConfig(process.env);
  const activas = toolsActivas(tools, config.TOOLS_DISABLED);
  return crearApp(config, activas).listen(config.PORT, config.HOST, (error?: Error) => {
    if (error) salir(error);
    console.log(`[mcp] ${config.MCP_NAME} en http://${config.HOST}:${config.PORT}/mcp ${config.MCP_TOKEN ? "(con token)" : "(sin token)"}`);
    console.log(`[mcp] Tools: ${activas.map((t) => t.nombre).join(", ") || "ninguna"}`);
  });
}

function salir(error: Error): never {
  console.error(`[mcp] ${error.message}`);
  process.exit(1);
}
