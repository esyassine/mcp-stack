import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import express from "express";
import { ejecutarChat } from "./chat-loop.js";
import { ErrorChat } from "./llm/tipos.js";
import { anadir } from "./sessions.js";
/** Build de la UI (npm run build en web/). La ruta vale desde src/ y desde dist/. */
const WEB = fileURLToPath(new URL("../../web/dist", import.meta.url));
export function crearApp({ llm, mcp, almacen, limites }) {
    const app = express();
    app.disable("x-powered-by");
    app.use(express.json());
    app.use(express.static(WEB));
    app.get("/health", (_req, res) => {
        res.json({ status: "ok" });
    });
    /**
     * Body: { message, conversationId? }. Responde con Server-Sent Events:
     * conversation → (text | tool_start | tool_end)* → done | error
     */
    app.post("/api/chat", async (req, res) => {
        const { message, conversationId } = (req.body ?? {});
        if (typeof message !== "string" || !message.trim()) {
            res.status(400).json({ error: "Falta el campo message." });
            return;
        }
        // Si el usuario cierra la página se cancela todo, para no seguir gastando tokens
        const cancelacion = new AbortController();
        res.on("close", () => cancelacion.abort());
        const id = conversationId ? String(conversationId) : randomUUID();
        let liberar;
        let anteriores = [];
        try {
            liberar = await almacen.reservar(id);
            if (!liberar) {
                res.status(409).json({ error: "Esta conversación ya tiene una respuesta en curso." });
                return;
            }
            // Una nueva se guarda ya, para poder continuarla aunque falle la primera respuesta
            if (conversationId)
                anteriores = await almacen.leer(id);
            else
                await almacen.guardar(id, []);
        }
        catch (error) {
            console.error("[chat] Error al abrir la conversación:", error);
            await liberar?.();
            res.status(503).json({ error: "No se puede acceder a las conversaciones. Prueba en un momento." });
            return;
        }
        if (!anteriores) {
            await liberar();
            res.status(404).json({ error: "La conversación no existe o ha caducado." });
            return;
        }
        res.writeHead(200, {
            "Content-Type": "text/event-stream",
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no", // que nginx no acumule el streaming
        });
        const enviar = (evento) => {
            if (!res.writableEnded && !res.destroyed)
                res.write(`data: ${JSON.stringify(evento)}\n\n`);
        };
        let final;
        try {
            enviar({ type: "conversation", id });
            const intercambio = await ejecutarChat({
                llm,
                mcp,
                historial: anteriores.flat(),
                pregunta: message,
                emitir: enviar,
                signal: cancelacion.signal,
                maxResultado: limites.resultado,
            });
            await almacen.guardar(id, anadir(anteriores, intercambio, limites.historial)).catch((error) => {
                throw new ErrorChat("La respuesta está completa, pero no se ha podido guardar: el chat no la recordará.", { cause: error });
            });
            final = { type: "done" };
        }
        catch (error) {
            console.error("[chat] Error:", error);
            final = { type: "error", message: mensajeParaUsuario(error, llm) };
        }
        finally {
            await liberar();
            if (final)
                enviar(final); // después de liberar, para poder preguntar otra vez nada más recibirlo
            res.end();
        }
    });
    app.use(errorComoJson);
    return app;
}
/** Sin esto, Express responde con una página HTML que incluye rutas internas del servidor. */
const errorComoJson = (error, _req, res, next) => {
    if (res.headersSent)
        return next(error);
    const status = error.status >= 400 && error.status < 500 ? error.status : 500;
    if (status === 500)
        console.error("[server] Error:", error);
    const mensajes = { 413: "El mensaje es demasiado largo.", 500: "Error interno del servidor." };
    res.status(status).json({ error: mensajes[status] ?? "La petición no es válida." });
};
/** El detalle técnico se queda en el log; aquí solo lo que ayuda al usuario. */
function mensajeParaUsuario(error, llm) {
    if (error instanceof ErrorChat)
        return error.message;
    return llm.explicarError(error) ?? "No se ha podido completar la respuesta. Revisa el log del servidor.";
}
