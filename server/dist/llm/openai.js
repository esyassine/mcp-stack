import OpenAI from "openai";
import { ErrorChat } from "./tipos.js";
/** Cualquier API compatible con Chat Completions: OpenAI, Azure, Gemini, Mistral, Ollama, vLLM... */
export class LlmOpenAI {
    opciones;
    nombre;
    cliente;
    constructor(opciones) {
        this.opciones = opciones;
        this.nombre = `${opciones.proveedor} · ${opciones.modelo}`;
        this.cliente = new OpenAI({ baseURL: opciones.baseURL, apiKey: opciones.apiKey });
    }
    mensajeUsuario(contexto, pregunta) {
        return { role: "user", content: `${contexto}\n\n${pregunta}` };
    }
    mensajeAsistente(texto) {
        return { role: "assistant", content: texto };
    }
    mensajesResultados(resultados) {
        // Aquí es un mensaje por tool, y no hay un campo para marcar los errores
        return resultados.map((r) => ({ role: "tool", tool_call_id: r.id, content: r.esError ? `ERROR: ${r.texto}` : r.texto }));
    }
    async turno({ system, tools, mensajes, alTexto, alUso, signal }) {
        const { modelo, reasoningEffort, pedirUso = true } = this.opciones;
        const stream = this.cliente.chat.completions.stream({
            model: modelo,
            messages: [{ role: "system", content: system }, ...mensajes],
            tools: tools.map((t) => ({
                type: "function",
                function: { name: t.name, description: t.description, parameters: t.inputSchema },
            })),
            ...(reasoningEffort && { reasoning_effort: reasoningEffort }),
            ...(pedirUso && { stream_options: { include_usage: true } }),
        }, { signal });
        stream.on("content", (delta) => alTexto(delta));
        let uso;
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
        if (!opcion)
            throw new ErrorChat("El modelo ha devuelto una respuesta vacía.");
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
    explicarError(error) {
        const { proveedor, modelo } = this.opciones;
        if (error instanceof OpenAI.AuthenticationError)
            return `La clave de ${proveedor} no es válida.`;
        if (error instanceof OpenAI.RateLimitError)
            return `${proveedor} rechaza la petición: límite de uso o falta de saldo.`;
        if (error instanceof OpenAI.NotFoundError)
            return `${proveedor} no encuentra el modelo ${modelo}.`;
        if (error instanceof OpenAI.APIConnectionError)
            return `No se puede conectar con ${proveedor}. ¿Está en marcha?`;
        if (error instanceof OpenAI.APIError)
            return `${proveedor} ha devuelto un error.`;
        return undefined;
    }
}
function aPeticion(id, { name, arguments: json }) {
    try {
        // Algunos modelos mandan una cadena vacía cuando la tool no lleva argumentos
        return { id, nombre: name, argumentos: JSON.parse(json || "{}") };
    }
    catch {
        throw new ErrorChat(`El modelo ha pedido ${name} con argumentos mal formados. Prueba otra vez.`);
    }
}
