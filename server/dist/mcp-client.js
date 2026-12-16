import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
/**
 * Conexión con mcp-server. Conecta al primer uso. Como mcp-server no guarda
 * sesiones, la conexión sigue valiendo aunque se reinicie.
 */
export class McpClient {
    url;
    token;
    conexion = null;
    constructor(url, token) {
        this.url = url;
        this.token = token;
    }
    async listTools(signal) {
        return (await (await this.conectar()).listTools(undefined, { signal })).tools;
    }
    async callTool(nombre, argumentos, signal) {
        const cliente = await this.conectar();
        const resultado = await cliente.callTool({ name: nombre, arguments: argumentos }, undefined, { signal });
        const bloques = resultado.content;
        return {
            texto: bloques.map((b) => b.text ?? `[contenido ${b.type} no soportado]`).join("\n"),
            esError: resultado.isError === true,
        };
    }
    async close() {
        const cliente = await this.conexion?.catch(() => null);
        this.conexion = null;
        await cliente?.close();
    }
    conectar() {
        this.conexion ??= this.abrir().catch((error) => {
            this.conexion = null; // el siguiente intento abre una conexión nueva
            throw error;
        });
        return this.conexion;
    }
    async abrir() {
        const headers = this.token ? { Authorization: `Bearer ${this.token}` } : {};
        const cliente = new Client({ name: "mcp-ui", version: "0.1.0" });
        await cliente.connect(new StreamableHTTPClientTransport(new URL(this.url), { requestInit: { headers } }));
        return cliente;
    }
}
