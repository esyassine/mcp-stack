import OpenAI from "openai";
import { ErrorChat, type Llm, type Mensaje, type OpcionesTurno, type Peticion, type Resultado } from "./tipos.js";

type Param = OpenAI.Chat.ChatCompletionMessageParam;

export interface OpcionesOpenAI {
  proveedor: string;
  baseURL: string;
  apiKey: string;
  modelo: string;
  /** Vacío = no se envía. Los GPT actuales solo admiten tools en esta API con "none". */
  reasoningEffort?: string;
  /** false si la API rechaza stream_options. Por defecto se envía, para que informe de los tokens. */
  pedirUso?: boolean;
}

/** Cualquier API compatible con Chat Completions: OpenAI, Azure, Gemini, Mistral, Ollama, vLLM... */
export class LlmOpenAI implements Llm {
  readonly nombre: string;
  private readonly cliente: OpenAI;

  constructor(private readonly opciones: OpcionesOpenAI) {
    this.nombre = `${opciones.proveedor} · ${opciones.modelo}`;
    this.cliente = new OpenAI({ baseURL: opciones.baseURL, apiKey: opciones.apiKey });
  }

  mensajeUsuario(contexto: string, pregunta: string): Mensaje {
    return { role: "user", content: `${contexto}\n\n${pregunta}` } satisfies Param;
  }

  mensajeAsistente(texto: string): Mensaje {
    return { role: "assistant", content: texto } satisfies Param;
  }

  mensajesResultados(resultados: Resultado[]): Mensaje[] {
    // Aquí es un mensaje por tool, y no hay un campo para marcar los errores
    return resultados.map(
      (r) =>
        ({ role: "tool", tool_call_id: r.id, content: r.esError ? `ERROR: ${r.texto}` : r.texto }) satisfies Param,
    );
  }

  async turno({ system, tools, mensajes, alTexto, alUso, signal }: OpcionesTurno) {
    const { modelo, reasoningEffort, pedirUso = true } = this.opciones;
    const stream = this.cliente.chat.completions.stream(
      {
        model: modelo,
        messages: [{ role: "system", content: system }, ...(mensajes as Param[])],
        tools: tools.map((t) => ({
          type: "function" as const,
          function: { name: t.name, description: t.description, parameters: t.inputSchema },
        })),
        ...(reasoningEffort && { reasoning_effort: reasoningEffort as OpenAI.ReasoningEffort }),
        ...(pedirUso && { stream_options: { include_usage: true } }),
      },
      { signal },
    );
    stream.on("content", (delta) => alTexto(delta));
    let uso: OpenAI.CompletionUsage | undefined;
    stream.on("chunk", (trozo) => {
      uso = trozo.usage ?? uso;
    });
    const opcion = (await stream.finalChatCompletion()).choices[0];
    if (uso) {
      alUso?.({
        entrada: uso.prompt_tokens,
        cache: uso.prompt_tokens_details?.cached_tokens ?? 0,
        salida: uso.completion_tokens,
      });
    }
    if (!opcion) throw new ErrorChat("El modelo ha devuelto una respuesta vacía.");

    if (opcion.finish_reason === "content_filter" || opcion.message.refusal) {
      throw new ErrorChat("El modelo no ha podido responder a esta petición.");
    }
    if (opcion.finish_reason === "length") {
      throw new ErrorChat("La respuesta era demasiado larga y se ha cortado.");
    }

    const llamadas = (opcion.message.tool_calls ?? []).filter((t) => t.type === "function");
    const mensaje = {
      role: "assistant",
      content: opcion.message.content,
      // Solo los campos estándar, porque algunos proveedores rechazan los demás.
      // extra_content lleva la firma de razonamiento que Gemini exige recibir de vuelta.
      ...(llamadas.length > 0 && {
        tool_calls: llamadas.map((t) => ({
          id: t.id,
          type: t.type,
          function: { name: t.function.name, arguments: t.function.arguments },
          ...("extra_content" in t && { extra_content: t.extra_content }),
        })),
      }),
    };
    return { mensaje, peticiones: llamadas.map((t) => aPeticion(t.id, t.function)) };
  }

  explicarError(error: unknown): string | undefined {
    const { proveedor, modelo } = this.opciones;
    if (error instanceof OpenAI.AuthenticationError) return `La clave de ${proveedor} no es válida.`;
    if (error instanceof OpenAI.RateLimitError) return `${proveedor} rechaza la petición: límite de uso o falta de saldo.`;
    if (error instanceof OpenAI.NotFoundError) return `${proveedor} no encuentra el modelo ${modelo}.`;
    if (error instanceof OpenAI.APIConnectionError) return `No se puede conectar con ${proveedor}. ¿Está en marcha?`;
    if (error instanceof OpenAI.APIError) return `${proveedor} ha devuelto un error.`;
    return undefined;
  }
}

function aPeticion(id: string, { name, arguments: json }: { name: string; arguments: string }): Peticion {
  try {
    // Algunos modelos mandan una cadena vacía cuando la tool no lleva argumentos
    return { id, nombre: name, argumentos: JSON.parse(json || "{}") };
  } catch {
    throw new ErrorChat(`El modelo ha pedido ${name} con argumentos mal formados. Prueba otra vez.`);
  }
}
