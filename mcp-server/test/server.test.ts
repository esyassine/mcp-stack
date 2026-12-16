import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { after, describe, test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { z } from "zod";
import { crearApp, toolsActivas } from "../src/app.js";
import { leerConfig } from "../src/config.js";
import { definirTool } from "../src/tool.js";
import { tools } from "../src/tools/index.js";

const TOKEN = "un-token-de-prueba-largo";

describe("MCP server", () => {
  const servidores: http.Server[] = [];
  const clientes: Client[] = [];

  async function levantar(env: Record<string, string> = {}, lista = tools): Promise<string> {
    const s = http.createServer(crearApp(leerConfig(env), lista));
    servidores.push(s);
    await new Promise<void>((ok) => s.listen(0, "127.0.0.1", ok));
    return `http://127.0.0.1:${(s.address() as AddressInfo).port}/mcp`;
  }

  async function conectar(url: string, token?: string): Promise<Client> {
    const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
    const c = new Client({ name: "prueba", version: "1" });
    await c.connect(new StreamableHTTPClientTransport(new URL(url), { requestInit: { headers } }));
    clientes.push(c);
    return c;
  }

  const texto = (r: any): string => r.content[0].text;

  after(async () => {
    for (const c of clientes) await c.close();
    for (const s of servidores) {
      s.close();
      s.closeAllConnections();
    }
  });

  test("publica las tools con su esquema y si son de solo lectura", async () => {
    const c = await conectar(await levantar());
    const saludar = (await c.listTools()).tools.find((t) => t.name === "saludar")!;
    assert.equal(saludar.annotations?.readOnlyHint, true);
    assert.deepEqual(saludar.inputSchema.required, ["nombre"]);
  });

  test("ejecuta una tool con valores por defecto y rechaza entradas no válidas", async () => {
    const c = await conectar(await levantar());
    assert.equal(texto(await c.callTool({ name: "saludar", arguments: { nombre: "Ana" } })), "¡Hola, Ana!");
    assert.equal((await c.callTool({ name: "saludar", arguments: {} })).isError, true);
  });

  test("los objetos salen como JSON y los fallos como error de la tool", async () => {
    const base = { descripcion: "d", entrada: { n: z.number() }, soloLectura: false };
    const c = await conectar(
      await levantar({}, [
        definirTool({ ...base, nombre: "doble", ejecutar: async ({ n }) => ({ doble: n * 2 }) }),
        definirTool({ ...base, nombre: "rota", ejecutar: () => { throw new Error("sin saldo"); } }),
      ]),
    );
    assert.deepEqual(JSON.parse(texto(await c.callTool({ name: "doble", arguments: { n: 4 } }))), { doble: 8 });
    const rota = await c.callTool({ name: "rota", arguments: { n: 1 } });
    assert.equal(rota.isError, true);
    assert.equal(texto(rota), "Error: sin saldo");
  });

  test("una API apagada da un mensaje claro", async () => {
    const c = await conectar(await levantar({ FESTIVOS_URL: "http://127.0.0.1:1" }));
    assert.equal(texto(await c.callTool({ name: "consultar_festivos", arguments: {} })), "Error: No se puede conectar con 127.0.0.1:1");
  });

  test("con MCP_TOKEN solo entra quien lo tiene", async () => {
    const url = await levantar({ MCP_TOKEN: TOKEN });
    await assert.rejects(conectar(url));
    await assert.rejects(conectar(url, "otro-token-distinto-largo"));
    assert.ok((await (await conectar(url, TOKEN)).listTools()).tools.length > 0);
  });

  test("no acepta un Host ajeno", async () => {
    const { port } = new URL(await levantar());
    const estado = await new Promise((ok) =>
      http.get({ host: "127.0.0.1", port, path: "/mcp", headers: { host: "malo.com" } }, (r) => ok(r.resume().statusCode)),
    );
    assert.equal(estado, 403);
  });

  test("no arranca con una configuración insegura o equivocada", () => {
    assert.throws(() => leerConfig({ HOST: "0.0.0.0" }), /MCP_TOKEN/);
    assert.throws(() => leerConfig({ PORT: "abc" }), /PORT/);
    assert.throws(() => leerConfig({ MCP_TOKEN: "corto" }), /16 caracteres/);
    assert.equal(leerConfig({ HOST: "0.0.0.0", MCP_TOKEN: TOKEN }).PORT, 3080);
    assert.equal(leerConfig({ MCP_TOKEN: "" }).MCP_TOKEN, undefined);
  });

  test("TOOLS_DISABLED quita tools y avisa de las erratas", () => {
    assert.deepEqual(toolsActivas(tools, ["saludar"]).map((t) => t.nombre), ["consultar_festivos"]);
    assert.throws(() => toolsActivas(tools, ["saldar"]), /no existe saldar/);
  });

  test("no hay dos tools con el mismo nombre", () => {
    assert.equal(new Set(tools.map((t) => t.nombre)).size, tools.length);
  });
});
