import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import type { Config } from "./config.js";

export interface Contexto {
  config: Config;
  /** Se cancela si el cliente deja de esperar. Pásalo a fetch. */
  signal: AbortSignal;
}

export interface DefinicionTool<E extends z.ZodRawShape> {
  /** En minúsculas y con guiones bajos: consultar_pedidos. */
  nombre: string;
  /** Lo que lee el LLM para decidir si la usa: qué hace, cuándo usarla y qué devuelve. */
  descripcion: string;
  entrada: E;
  /** false si envía, crea, cambia o borra algo. */
  soloLectura: boolean;
  /** Devuelve texto o un objeto, que se envía como JSON. Si falla, lanza un Error. */
  ejecutar: (entrada: z.output<z.ZodObject<E>>, contexto: Contexto) => unknown;
}

export interface ToolRegistrable {
  nombre: string;
  registrar: (server: McpServer, config: Config) => void;
}

/** Se encarga de validar la entrada, del formato MCP, de los errores y del log. */
export function definirTool<E extends z.ZodRawShape>(def: DefinicionTool<E>): ToolRegistrable {
  const esquema = z.object(def.entrada);
  return {
    nombre: def.nombre,
    registrar: (server, config) => {
      server.registerTool(
        def.nombre,
        {
          description: def.descripcion,
          inputSchema: esquema,
          annotations: { readOnlyHint: def.soloLectura },
        },
        async (entrada: unknown, { signal }: { signal: AbortSignal }): Promise<CallToolResult> => {
          const inicio = Date.now();
          try {
            const resultado = await def.ejecutar(entrada as z.output<typeof esquema>, { config, signal });
            console.log(`[tool] ${def.nombre} ok (${Date.now() - inicio} ms)`);
            const texto = typeof resultado === "string" ? resultado : JSON.stringify(resultado ?? null, null, 2);
            return { content: [{ type: "text", text: texto }] };
          } catch (error) {
            console.error(`[tool] ${def.nombre} falló (${Date.now() - inicio} ms):`, error);
            // El LLM recibe el mensaje para poder explicarlo
            return { content: [{ type: "text", text: `Error: ${(error as Error).message}` }], isError: true };
          }
        },
      );
    },
  };
}
