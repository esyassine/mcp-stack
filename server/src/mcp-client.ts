import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { Tool } from "@modelcontextprotocol/sdk/types.js";

export interface ResultadoTool {
  texto: string;
  esError: boolean;
}

/**
 * Conexión con mcp-server. Conecta al primer uso. Como mcp-server no guarda
 * sesiones, la conexión sigue valiendo aunque se reinicie.
 */
export class McpClient {
  private conexion: Promise<Client> | null = null;

  constructor(
    private readonly url: string,
    private readonly token?: string,
  ) {}

  async listTools(signal?: AbortSignal): Promise<Tool[]> {
    return (await (await this.conectar()).listTools(undefined, { signal })).tools;
  }

  async callTool(nombre: string, argumentos: Record<string, unknown>, signal?: AbortSignal): Promise<ResultadoTool> {
    const cliente = await this.conectar();
    const resultado = await cliente.callTool({ name: nombre, arguments: argumentos }, undefined, { signal });
    const bloques = resultado.content as Array<{ type: string; text?: string }>;
    return {
      texto: bloques.map((b) => b.text ?? `[contenido ${b.type} no soportado]`).join("\n"),
      esError: resultado.isError === true,
    };
  }

  async close(): Promise<void> {
    const cliente = await this.conexion?.catch(() => null);
    this.conexion = null;
    await cliente?.close();
  }

  private conectar(): Promise<Client> {
    this.conexion ??= this.abrir().catch((error) => {
      this.conexion = null; // el siguiente intento abre una conexión nueva
      throw error;
    });
    return this.conexion;
  }

  private async abrir(): Promise<Client> {
    const headers: Record<string, string> = this.token ? { Authorization: `Bearer ${this.token}` } : {};
    const cliente = new Client({ name: "mcp-ui", version: "0.1.0" });
    await cliente.connect(new StreamableHTTPClientTransport(new URL(this.url), { requestInit: { headers } }));
    return cliente;
  }
}
