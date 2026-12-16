import { createHash, timingSafeEqual } from "node:crypto";
import { createMcpExpressApp } from "@modelcontextprotocol/sdk/server/express.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import type { Express, RequestHandler } from "express";
import type { Config } from "./config.js";
import type { ToolRegistrable } from "./tool.js";

export function crearApp(config: Config, tools: ToolRegistrable[]): Express {
  const app = createMcpExpressApp({
    host: config.HOST,
    allowedHosts: config.ALLOWED_HOSTS.length > 0 ? config.ALLOWED_HOSTS : undefined,
  });
  app.disable("x-powered-by");

  app.get("/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  if (config.MCP_TOKEN) app.use("/mcp", exigirToken(config.MCP_TOKEN));

  // Sin sesiones: cada petición se vale por sí sola. Así el servidor se puede
  // reiniciar o tener varias réplicas sin que los clientes lo noten.
  app.post("/mcp", async (req, res) => {
    const server = new McpServer({ name: config.MCP_NAME, version: "0.1.0" });
    for (const tool of tools) tool.registrar(server, config);
    const transporte = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on("close", () => void server.close());
    try {
      await server.connect(transporte);
      await transporte.handleRequest(req, res, req.body);
    } catch (error) {
      console.error("[mcp] Error en la petición:", error);
      if (!res.headersSent) res.status(500).json(errorRpc(-32603, "Error interno"));
    }
  });

  // GET y DELETE solo tienen sentido con sesiones
  app.all("/mcp", (_req, res) => {
    res.status(405).set("Allow", "POST").json(errorRpc(-32000, "Método no permitido"));
  });

  return app;
}

/** Quita las desactivadas. Un nombre que no existe es un error, para no dejar publicada una tool por una errata. */
export function toolsActivas(todas: ToolRegistrable[], desactivadas: string[]): ToolRegistrable[] {
  const desconocidas = desactivadas.filter((d) => !todas.some((t) => t.nombre === d));
  if (desconocidas.length > 0) throw new Error(`TOOLS_DISABLED: no existe ${desconocidas.join(", ")}`);
  return todas.filter((t) => !desactivadas.includes(t.nombre));
}

function exigirToken(token: string): RequestHandler {
  const esperado = huella(`Bearer ${token}`);
  return (req, res, next) => {
    if (timingSafeEqual(huella(req.headers.authorization ?? ""), esperado)) return next();
    res.status(401).set("WWW-Authenticate", "Bearer").json(errorRpc(-32001, "Token no válido"));
  };
}

/** Iguala la longitud, como exige timingSafeEqual. */
function huella(texto: string): Buffer {
  return createHash("sha256").update(texto).digest();
}

function errorRpc(code: number, message: string): object {
  return { jsonrpc: "2.0", error: { code, message }, id: null };
}
