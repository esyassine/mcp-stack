/**
 * Prueba el recorrido completo por HTTP: app → Claude (simulado) → MCP server (real, en memoria).
 */
import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, beforeEach, describe, mock, test } from "node:test";
import Anthropic from "@anthropic-ai/sdk";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { crearApp } from "../src/app.js";
import { LlmClaude } from "../src/llm/claude.js";
import { McpClient } from "../src/mcp-client.js";
import { AlmacenMemoria } from "../src/sessions.js";

type Bloque = { type: "text"; text: string } | { type: "tool_use"; id: string; name: string; input: object };
type Guion = { bloques: Bloque[]; stop: string } | { status: number };

const MAX_RESULTADO = 200;

let guion: Guion[] = [];
let peticiones: any[] = [];
let ejecutadas: Array<{ name: string; args: unknown }> = [];
let fallaTool = false;
let respuestaTool: string | undefined;
/** Si se define, Claude o la tool se quedan esperando a medias, para probar Detener. */
let cuelga: "claude" | "tool" | undefined;

const texto = (text: string): Guion => ({ bloques: [{ type: "text", text }], stop: "end_turn" });
const pide = (...nombres: string[]): Guion => ({
  bloques: nombres.map((name, i) => ({ type: "tool_use", id: `toolu_${i}`, name, input: { fecha: "16/12/2026" } })),
  stop: "tool_use",
});

async function leerJson(req: http.IncomingMessage): Promise<any> {
  let cuerpo = "";
  for await (const trozo of req) cuerpo += trozo;
  return cuerpo ? JSON.parse(cuerpo) : undefined;
}

const claudeFalso = http.createServer(async (req, res) => {
  peticiones.push(await leerJson(req));
  const paso = guion.shift();
  if (!paso || "status" in paso) {
    res.writeHead(paso?.status ?? 400, { "content-type": "application/json" });
    res.end(JSON.stringify({ type: "error", error: { type: "api_error", message: "fallo simulado" } }));
    return;
  }
  res.writeHead(200, { "content-type": "text/event-stream" });
  const ev = (type: string, datos: object) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...datos })}\n\n`);
  ev("message_start", {
    message: { id: "msg_1", type: "message", role: "assistant", model: "m", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } },
  });
  paso.bloques.forEach((b, index) => {
    const esTexto = b.type === "text";
    ev("content_block_start", { index, content_block: esTexto ? { type: "text", text: "" } : { ...b, input: {} } });
    ev("content_block_delta", {
      index,
      delta: esTexto ? { type: "text_delta", text: b.text } : { type: "input_json_delta", partial_json: JSON.stringify(b.input) },
    });
    ev("content_block_stop", { index });
  });
  if (cuelga === "claude") return;
  ev("message_delta", { delta: { stop_reason: paso.stop, stop_sequence: null }, usage: { output_tokens: 1 } });
  ev("message_stop", {});
  res.end();
});

// Sin sesiones, como mcp-server
const mcpReal = http.createServer(async (req, res) => {
  if (req.method !== "POST") {
    res.writeHead(405).end();
    return;
  }
  const server = new Server({ name: "prueba", version: "1" }, { capabilities: { tools: {} } });
  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: ["consultar_pedidos", "consultar_stock", "enviar_email"].map((name) => ({
      name,
      description: name,
      inputSchema: { type: "object" as const },
      annotations: { readOnlyHint: name !== "enviar_email" },
    })),
  }));
  server.setRequestHandler(CallToolRequestSchema, async ({ params }) => {
    ejecutadas.push({ name: params.name, args: params.arguments });
    if (cuelga === "tool") await new Promise(() => {});
    if (respuestaTool) return { content: [{ type: "text", text: respuestaTool }] };
    if (fallaTool) return { content: [{ type: "text", text: "API caída" }], isError: true };
    return { content: [{ type: "text", text: `datos de ${params.name}` }] };
  });
  const transporte = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transporte);
  await transporte.handleRequest(req, res, await leerJson(req));
});

let servidorApp: http.Server;
let mcp: McpClient;
const almacen = new AlmacenMemoria();
let base: string;

const escuchar = (s: http.Server) =>
  new Promise<string>((ok) => s.listen(0, "127.0.0.1", () => ok(`http://127.0.0.1:${(s.address() as AddressInfo).port}`)));

// Dentro de un describe porque en Node 20.6 un `after` global no llega a ejecutarse
describe("POST /api/chat", () => {
  before(async () => {
    const claude = new Anthropic({ apiKey: "prueba", baseURL: await escuchar(claudeFalso), maxRetries: 0 });
    mcp = new McpClient(`${await escuchar(mcpReal)}/mcp`);
    servidorApp = http.createServer(crearApp({ llm: new LlmClaude("claude", claude, "claude-opus-5-5"), mcp, almacen, limites: { historial: 100_000, resultado: MAX_RESULTADO } }));
    base = await escuchar(servidorApp);
  });

  beforeEach(() => {
    guion = [];
    peticiones = [];
    ejecutadas = [];
    fallaTool = false;
    respuestaTool = undefined;
    cuelga = undefined;
  });

  after(async () => {
    await mcp.close();
    for (const s of [servidorApp, claudeFalso, mcpReal]) {
      s.close();
      s.closeAllConnections();
    }
  });

  async function chatear(message: unknown, conversationId?: string) {
    const res = await fetch(`${base}/api/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ message, conversationId }),
    });
    const cuerpo = await res.text();
    const eventos: any[] = res.ok ? cuerpo.trim().split("\n\n").map((l) => JSON.parse(l.slice("data: ".length))) : [];
    return { status: res.status, eventos, id: eventos[0]?.id as string, tipos: eventos.map((e) => e.type) };
  }

  test("ejecuta la tool que pide Claude y le devuelve el resultado", async () => {
    guion = [pide("consultar_pedidos"), texto("Hay 72 pedidos")];
    const r = await chatear("¿cuántos pedidos hay?");

    assert.deepEqual(r.tipos, ["conversation", "tool_start", "tool_end", "text", "done"]);
    assert.equal(r.eventos[3].text, "Hay 72 pedidos");
    assert.deepEqual(ejecutadas, [{ name: "consultar_pedidos", args: { fecha: "16/12/2026" } }]);
    const resultado = peticiones[1].messages.at(-1).content[0];
    assert.equal(resultado.tool_use_id, "toolu_0");
    assert.equal(resultado.content, "datos de consultar_pedidos");
  });

  test("no ofrece ni ejecuta las tools que no son de solo lectura", async () => {
    guion = [pide("enviar_email"), texto("No puedo enviar emails")];
    await chatear("manda el email");

    assert.deepEqual(peticiones[0].tools.map((t: any) => t.name), ["consultar_pedidos", "consultar_stock"]);
    assert.deepEqual(ejecutadas, []);
    assert.equal(peticiones[1].messages.at(-1).content[0].is_error, true);
  });

  test("varias tools a la vez vuelven en un único mensaje", async () => {
    guion = [pide("consultar_pedidos", "consultar_stock"), texto("ok")];
    await chatear("resumen");
    assert.equal(peticiones[1].messages.at(-1).content.length, 2);
  });

  test("mantiene el historial entre preguntas", async () => {
    guion = [texto("uno"), texto("dos")];
    const { id } = await chatear("primera");
    await chatear("segunda", id);
    assert.deepEqual(peticiones[1].messages.map((m: any) => m.role), ["user", "assistant", "user"]);
    // Lo ya enviado no cambia: si cambiara, se perdería la caché y el razonamiento
    assert.deepEqual(peticiones[1].messages[0].content[1].text, "primera");
  });

  test("si el MCP server está apagado lo dice, y se recupera al encenderlo", async () => {
    const { port } = mcpReal.address() as AddressInfo;
    await new Promise<void>((ok) => {
      mcpReal.close(() => ok());
      mcpReal.closeAllConnections();
    });
    assert.match((await chatear("hola")).eventos.at(-1).message, /No se puede conectar con el MCP server/);

    await new Promise<void>((ok) => mcpReal.listen(port, "127.0.0.1", ok));
    guion = [pide("consultar_stock"), texto("después")];
    assert.equal((await chatear("¿y el stock?")).tipos.at(-1), "done");
  });

  test("un fallo de la tool llega a Claude como error", async () => {
    fallaTool = true;
    guion = [pide("consultar_pedidos"), texto("La API no responde")];
    const r = await chatear("¿pedidos?");
    assert.equal(r.eventos.find((e) => e.type === "tool_end").ok, false);
    assert.equal(peticiones[1].messages.at(-1).content[0].is_error, true);
  });

  test("si Claude falla, avisa y la conversación se puede continuar", async () => {
    guion = [texto("uno")];
    const { id } = await chatear("primera");
    guion = [{ status: 500 }];
    const fallo = await chatear("falla", id);
    assert.equal(fallo.tipos.at(-1), "error");
    guion = [texto("dos")];
    await chatear("segunda", id);
    assert.equal(peticiones.at(-1).messages.length, 3); // sin rastro de la pregunta fallida
  });

  test("corta el bucle si el LLM no deja de pedir tools", async () => {
    guion = Array.from({ length: 20 }, () => pide("consultar_stock"));
    const r = await chatear("bucle");
    assert.equal(r.tipos.at(-1), "error");
    assert.equal(peticiones.length, 8);
  });

  /** Pregunta y corta la conexión, como el botón Detener, cuando llega un evento de ese tipo. */
  async function detenerAl(tipo: string, message: string): Promise<string> {
    const control = new AbortController();
    const res = await fetch(`${base}/api/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ message }),
      signal: control.signal,
    });
    let recibido = "";
    const lector = res.body!.pipeThrough(new TextDecoderStream()).getReader();
    while (!recibido.includes(`"type":"${tipo}"`)) recibido += (await lector.read()).value;
    control.abort();
    return JSON.parse(recibido.split("\n\n")[0]!.slice("data: ".length)).id;
  }

  /** El servidor tarda un instante en enterarse del corte; mientras, responde 409. */
  async function continuar(message: string, id: string): Promise<void> {
    cuelga = undefined;
    for (let i = 0; i < 50; i++) {
      guion = [texto("sigo")];
      if ((await chatear(message, id)).status !== 409) return;
      await new Promise((ok) => setTimeout(ok, 20));
    }
    assert.fail("la conversación sigue ocupada");
  }

  test("al detener, recuerda la pregunta y el texto que ya se había escrito", async () => {
    cuelga = "claude";
    guion = [texto("Los festivos son")];
    const id = await detenerAl("text", "¿festivos?");
    await continuar("continúa", id);

    const { messages } = peticiones.at(-1);
    assert.deepEqual(messages.map((m: any) => m.role), ["user", "assistant", "user"]);
    assert.equal(messages[0].content[1].text, "¿festivos?");
    assert.match(messages[1].content[0].text, /^Los festivos son\n\n\[El usuario ha detenido/);
  });

  test("al detener durante una tool, no queda una petición sin resultado", async () => {
    cuelga = "tool";
    guion = [pide("consultar_stock")];
    const id = await detenerAl("tool_start", "¿stock?");
    await continuar("continúa", id);

    const { messages } = peticiones.at(-1);
    assert.deepEqual(messages.map((m: any) => m.role), ["user", "assistant", "user"]);
    assert.equal(JSON.stringify(messages).includes("tool_use"), false);
  });

  test("recorta los resultados enormes y avisa al LLM", async () => {
    respuestaTool = "x".repeat(MAX_RESULTADO - 1) + "😀".repeat(500);
    guion = [pide("consultar_stock"), texto("ok")];
    await chatear("¿stock?");
    const { content } = peticiones[1].messages.at(-1).content[0];
    assert.match(content, /^x{199}\n\n\[Resultado incompleto: se han recibido 200 de 1199 caracteres/);
  });

  test("registra los tokens de todas las llamadas de una pregunta", async () => {
    const log = mock.method(console, "log", () => {});
    try {
      guion = [pide("consultar_stock"), texto("ok")];
      await chatear("¿stock?");
      const lineas = log.mock.calls.map((c) => String(c.arguments[0])).filter((l) => l.startsWith("[tokens]"));
      assert.deepEqual(lineas, ["[tokens] claude · claude-opus-5-5 | llamadas: 2 | entrada: 2 (caché: 0) | salida: 2"]);
    } finally {
      log.mock.restore();
    }
  });

  test("los errores de la petición salen en JSON y sin rutas del servidor", async () => {
    const enviar = async (body: string) => {
      const res = await fetch(`${base}/api/chat`, { method: "POST", headers: { "content-type": "application/json" }, body });
      return [res.status, await res.json()];
    };
    assert.deepEqual(await enviar("{roto"), [400, { error: "La petición no es válida." }]);
    assert.deepEqual(await enviar(JSON.stringify({ message: "x".repeat(200_000) })), [413, { error: "El mensaje es demasiado largo." }]);
  });

  test("no genera dos respuestas a la vez en la misma conversación", async () => {
    guion = [texto("uno")];
    const { id } = await chatear("primera");
    const liberar = await almacen.reservar(id);
    assert.equal((await chatear("segunda", id)).status, 409);
    await liberar!();
    guion = [texto("dos")];
    assert.equal((await chatear("segunda", id)).tipos.at(-1), "done");
  });

  test("si el almacén falla, lo dice y no deja la conversación reservada", async () => {
    guion = [texto("uno")];
    const { id } = await chatear("primera");
    const roto = async () => { throw new Error("Redis apagado"); };

    const leer = mock.method(almacen, "leer", roto);
    assert.equal((await chatear("segunda", id)).status, 503);
    leer.mock.restore();

    const guardar = mock.method(almacen, "guardar", roto);
    guion = [texto("dos")];
    assert.match((await chatear("segunda", id)).eventos.at(-1).message, /no se ha podido guardar/);
    guardar.mock.restore();

    guion = [texto("tres")];
    assert.equal((await chatear("tercera", id)).tipos.at(-1), "done");
  });

  test("rechaza peticiones mal formadas", async () => {
    assert.equal((await chatear("  ")).status, 400);
    assert.equal((await chatear("hola", "no-existe")).status, 404);
  });
});
