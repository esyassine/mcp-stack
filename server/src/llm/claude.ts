import Anthropic from "@anthropic-ai/sdk";
import { ErrorChat, type Llm, type Mensaje, type OpcionesTurno, type Resultado } from "./tipos.js";

type Bloque = Anthropic.Beta.BetaContentBlock;

/** Lo común a la API directa, Bedrock, Vertex y Foundry. */
export interface ClienteClaude {
  beta: { messages: Pick<Anthropic["beta"]["messages"], "stream"> };
}

/** Modelos que, si un filtro de seguridad rechaza la petición, admiten que la API la reintente en otro. */
const CON_FALLBACK = new Set(["claude-opus-5-5", "claude-opus-5", "claude-sonnet-5-5", "claude-fable-5-2", "claude-fable-5-1"]);

/** Claude: API directa o a través de una nube. */
export class LlmClaude implements Llm {
  readonly nombre: string;

  constructor(
    proveedor: string,
    private readonly cliente: ClienteClaude,
    private readonly modelo: string,
  ) {
    this.nombre = `${proveedor} · ${modelo}`;
    // Las nubes no ofrecen el reintento en otro modelo
    this.extras =
      proveedor === "claude" && CON_FALLBACK.has(modelo)
        ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" }
        : {};
  }

  private readonly extras: Pick<Anthropic.Beta.MessageCreateParams, "betas" | "fallbacks">;

  mensajeUsuario(contexto: string, pregunta: string): Mensaje {
    return {
      role: "user",
      content: [
        { type: "text", text: contexto },
        { type: "text", text: pregunta },
      ],
    } satisfies Anthropic.Beta.BetaMessageParam;
  }

  mensajeAsistente(texto: string): Mensaje {
    return { role: "assistant", content: [{ type: "text", text: texto }] } satisfies Anthropic.Beta.BetaMessageParam;
  }

  mensajesResultados(resultados: Resultado[]): Mensaje[] {
    // Todos juntos en un único mensaje, como pide la API
    const content = resultados.map((r) => ({
      type: "tool_result" as const,
      tool_use_id: r.id,
      content: r.texto,
      is_error: r.esError,
    }));
    return [{ role: "user", content } satisfies Anthropic.Beta.BetaMessageParam];
  }

  async turno({ system, tools, mensajes, alTexto, alUso, signal }: OpcionesTurno) {
    const stream = this.cliente.beta.messages.stream(
      {
        model: this.modelo,
        max_tokens: 64000,
        output_config: { effort: "medium" },
        cache_control: { type: "ephemeral" },
        system,
        tools: tools.map((t) => ({
          name: t.name,
          description: t.description,
          input_schema: t.inputSchema as Anthropic.Beta.BetaTool.InputSchema,
        })),
        messages: mensajes as Anthropic.Beta.BetaMessageParam[],
        ...this.extras,
      },
      { signal },
    );
    stream.on("text", alTexto);
    const respuesta = await stream.finalMessage();

    // Claude cuenta aparte los tokens que lee de la caché y los que guarda en ella
    const { input_tokens, cache_read_input_tokens, cache_creation_input_tokens, output_tokens } = respuesta.usage;
    const cache = cache_read_input_tokens ?? 0;
    alUso?.({ entrada: input_tokens + cache + (cache_creation_input_tokens ?? 0), cache, salida: output_tokens });

    if (respuesta.stop_reason === "refusal") {
      throw new ErrorChat("El modelo no ha podido responder a esta petición.");
    }
    if (respuesta.stop_reason === "max_tokens") {
      throw new ErrorChat("La respuesta era demasiado larga y se ha cortado.");
    }

    // Se guarda el contenido entero, no solo el texto: Claude necesita sus propios bloques
    const content = limpiarFallback(respuesta.content);
    const peticiones = content
      .filter((b) => b.type === "tool_use")
      .map((b) => ({ id: b.id, nombre: b.name, argumentos: b.input as Record<string, unknown> }));
    return { mensaje: { role: "assistant", content }, peticiones };
  }

  explicarError(error: unknown): string | undefined {
    if (error instanceof Anthropic.CredentialsError) return "Faltan las credenciales de Claude en el servidor.";
    if (error instanceof Anthropic.AuthenticationError) return "Las credenciales de Claude no son válidas.";
    if (error instanceof Anthropic.RateLimitError) return "Demasiadas peticiones al modelo. Prueba en un momento.";
    if (error instanceof Anthropic.NotFoundError) return `No se encuentra el modelo ${this.modelo}.`;
    if (error instanceof Anthropic.APIConnectionError) return "No se puede conectar con la API de Claude.";
    if (error instanceof Anthropic.APIError) return "La API de Claude ha devuelto un error.";
    return undefined;
  }
}

/**
 * Si otro modelo tomó el relevo a mitad de respuesta, el razonamiento y las
 * tools que el primero dejó a medias no se pueden reenviar ni ejecutar.
 */
function limpiarFallback(contenido: Bloque[]): Bloque[] {
  const relevo = contenido.findLastIndex((b) => b.type === "fallback");
  return contenido.filter((b, i) => i >= relevo || b.type === "text" || b.type === "fallback");
}
