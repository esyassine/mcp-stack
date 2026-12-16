import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, beforeEach, describe, test } from "node:test";
import { parse } from "dotenv";
import { crearLlm } from "../src/llm/index.js";
import { LlmDemo } from "../src/llm/demo.js";
import { LlmOpenAI } from "../src/llm/openai.js";
import type { OpcionesTurno, Uso } from "../src/llm/tipos.js";

const PLANTILLA = parse(readFileSync(new URL("../.env.example", import.meta.url)));

describe("configuración de proveedores", () => {
  // Lo que cada usuario tiene que rellenar a mano
  const CLAVES: Record<string, Record<string, string>> = {
    demo: {},
    claude: {},
    ollama: {},
    openai: { OPENAI_API_KEY: "x" },
    azure: { AZURE_OPENAI_API_KEY: "x", AZURE_OPENAI_DEPLOYMENT: "mi-gpt" },
    gemini: { GEMINI_API_KEY: "x" },
    mistral: { MISTRAL_API_KEY: "x" },
    bedrock: {},
    vertex: { VERTEX_PROJECT_ID: "p" },
    foundry: { FOUNDRY_RESOURCE: "r", FOUNDRY_API_KEY: "x" },
    compatible: { COMPATIBLE_MODEL: "m" },
  };

  for (const [proveedor, claves] of Object.entries(CLAVES)) {
    test(`${proveedor}: basta con .env.example y sus claves`, async () => {
      const llm = await crearLlm({ ...PLANTILLA, LLM_PROVIDER: proveedor, ...claves });
      assert.match(llm.nombre, new RegExp(`^${proveedor}`));
    });

    const falta = Object.keys(claves)[0];
    if (falta) {
      test(`${proveedor}: si falta ${falta}, lo dice`, async () => {
        await assert.rejects(crearLlm({ ...PLANTILLA, LLM_PROVIDER: proveedor }), new RegExp(`Falta ${falta}`));
      });
    }
  }

  test("un proveedor que no existe da la lista de opciones", async () => {
    await assert.rejects(crearLlm({ LLM_PROVIDER: "gpt" }), /Opciones: demo, claude/);
  });
});

describe("APIs compatibles con OpenAI", () => {
  let trozos: object[] = [];
  let estado = 200;
  let peticion: any;
  let baseURL: string;

  const servidor = http.createServer(async (req, res) => {
    let cuerpo = "";
    for await (const t of req) cuerpo += t;
    peticion = JSON.parse(cuerpo);
    if (estado !== 200) {
      res.writeHead(estado, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: { message: "fallo simulado" } }));
      return;
    }
    res.writeHead(200, { "content-type": "text/event-stream" });
    for (const t of trozos) {
      res.write(`data: ${JSON.stringify({ id: "c", object: "chat.completion.chunk", created: 1, model: "m", ...t })}\n\n`);
    }
    res.end("data: [DONE]\n\n");
  });

  const delta = (d: object, finish_reason: string | null = null) => ({ choices: [{ index: 0, delta: d, finish_reason }] });
  const crear = (extra = {}) => new LlmOpenAI({ proveedor: "ollama", baseURL, apiKey: "x", modelo: "m", ...extra });
  const turno = (llm: LlmOpenAI, extra: Partial<OpcionesTurno> = {}) =>
    llm.turno({
      system: "sistema",
      tools: [{ name: "consultar_pedidos", description: "d", inputSchema: { type: "object" } }],
      mensajes: [llm.mensajeUsuario("[fecha]", "hola")],
      alTexto: () => {},
      ...extra,
    });

  before(async () => {
    await new Promise<void>((ok) => servidor.listen(0, "127.0.0.1", ok));
    baseURL = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}/v1`;
  });
  beforeEach(() => {
    estado = 200;
  });
  after(() => {
    servidor.close();
    servidor.closeAllConnections();
  });

  test("entrega el texto según llega e ignora el razonamiento del modelo", async () => {
    trozos = [delta({ role: "assistant", content: "", reasoning: "mmm" }), delta({ content: "Vais " }), delta({ content: "bien" }, "stop")];
    const recibido: string[] = [];
    const r = await turno(crear(), { alTexto: (t) => recibido.push(t) });
    assert.equal(recibido.join(""), "Vais bien");
    assert.deepEqual(r, { mensaje: { role: "assistant", content: "Vais bien" }, peticiones: [] });
    assert.equal(peticion.messages[0].role, "system");
    assert.equal("reasoning_effort" in peticion, false);
  });

  test("junta los argumentos troceados y conserva la firma de Gemini", async () => {
    const extra_content = { google: { thought_signature: "firma" } };
    trozos = [
      delta({ role: "assistant", tool_calls: [{ index: 0, id: "t1", type: "function", extra_content, function: { name: "consultar_pedidos", arguments: '{"fecha":' } }] }),
      delta({ tool_calls: [{ index: 0, function: { arguments: '"16/12/2026"}' } }] }),
      delta({ tool_calls: [{ index: 1, id: "t2", type: "function", function: { name: "consultar_stock", arguments: "" } }] }),
      delta({}, "tool_calls"),
    ];
    const llm = crear({ reasoningEffort: "none" });
    const { mensaje, peticiones } = await turno(llm);
    assert.equal(peticion.reasoning_effort, "none");
    assert.deepEqual(peticiones, [
      { id: "t1", nombre: "consultar_pedidos", argumentos: { fecha: "16/12/2026" } },
      { id: "t2", nombre: "consultar_stock", argumentos: {} },
    ]);

    // Segunda vuelta: la petición y los resultados vuelven al modelo
    trozos = [delta({ role: "assistant", content: "ok" }, "stop")];
    const resultados = llm.mensajesResultados([
      { id: "t1", texto: "72 %", esError: false },
      { id: "t2", texto: "caído", esError: true },
    ]);
    await turno(llm, { mensajes: [mensaje, ...resultados] });
    const [, asistente, r1, r2] = peticion.messages;
    assert.deepEqual(asistente.tool_calls[0].extra_content, extra_content);
    assert.deepEqual(Object.keys(asistente.tool_calls[1]), ["id", "type", "function"]);
    assert.deepEqual(r1, { role: "tool", tool_call_id: "t1", content: "72 %" });
    assert.equal(r2.content, "ERROR: caído");
  });

  test("informa de los tokens, también si la respuesta se corta por larga", async () => {
    const usos: Uso[] = [];
    trozos = [
      delta({ role: "assistant", content: "Vais" }, "length"),
      { choices: [], usage: { prompt_tokens: 100, completion_tokens: 7, total_tokens: 107, prompt_tokens_details: { cached_tokens: 60 } } },
    ];
    await assert.rejects(turno(crear(), { alUso: (u) => usos.push(u) }), /demasiado larga/);
    assert.deepEqual(usos, [{ entrada: 100, cache: 60, salida: 7 }]);
    assert.deepEqual(peticion.stream_options, { include_usage: true });
  });

  test("no pide los tokens a las API que no lo admiten", async () => {
    trozos = [delta({ role: "assistant", content: "ok" }, "stop")];
    await turno(crear({ pedirUso: false }));
    assert.equal("stream_options" in peticion, false);
  });

  test("explica los errores más habituales", async () => {
    const llm = crear();
    for (const [codigo, texto] of [[401, /clave/], [404, /no encuentra el modelo m/]] as const) {
      estado = codigo;
      const error = await turno(llm).catch((e) => e);
      assert.match(llm.explicarError(error)!, texto);
    }
    const apagado = crear({ baseURL: "http://127.0.0.1:1/v1" });
    assert.match(apagado.explicarError(await turno(apagado).catch((e) => e))!, /No se puede conectar con ollama/);
  });
});

describe("modo demo", () => {
  const tools: OpcionesTurno["tools"] = [
    {
      name: "consultar_festivos",
      description: "Festivos de un año",
      inputSchema: { type: "object", properties: { anio: { type: "integer" } } },
    },
    { name: "saludar", description: "Saluda", inputSchema: { type: "object", properties: { nombre: { type: "string" } }, required: ["nombre"] } },
  ];
  const pedir = async (pregunta: string) => {
    const llm = new LlmDemo();
    let texto = "";
    const r = await llm.turno({ system: "", tools, mensajes: [llm.mensajeUsuario("", pregunta)], alTexto: (t) => (texto += t) });
    return { texto, peticiones: r.peticiones.map((p) => [p.nombre, p.argumentos]) };
  };

  test("reconoce la tool y sus datos", async () => {
    assert.deepEqual((await pedir("¿Qué festivos hay?")).peticiones, [["consultar_festivos", {}]]);
    assert.deepEqual((await pedir("festivo anio=2027")).peticiones, [["consultar_festivos", { anio: 2027 }]]);
    assert.deepEqual((await pedir('saludar nombre="Ana López"')).peticiones, [["saludar", { nombre: "Ana López" }]]);
  });

  test("si no la reconoce o faltan datos, explica cómo pedirla", async () => {
    assert.match((await pedir("¿Qué puedes hacer?")).texto, /`consultar_festivos`: Festivos de un año/);
    assert.match((await pedir("saluda a Ana")).texto, /saludar nombre=\.\.\./);
  });
});
