import { useRef, useState } from "react";
import { preguntar, type EventoChat } from "./api";

export type Parte =
  | { tipo: "texto"; texto: string }
  | { tipo: "tool"; id: string; nombre: string; estado: "en_curso" | "ok" | "error" };

export interface Mensaje {
  id: number;
  rol: "usuario" | "asistente";
  partes: Parte[];
  aviso?: { tipo: "error" | "info"; texto: string };
}

export function useChat() {
  const [mensajes, setMensajes] = useState<Mensaje[]>([]);
  const [respondiendo, setRespondiendo] = useState(false);
  const conversacion = useRef<string | undefined>(undefined);
  const cancelacion = useRef<AbortController | null>(null);
  const siguienteId = useRef(0);

  async function enviar(texto: string): Promise<void> {
    const control = new AbortController();
    cancelacion.current = control;
    const idRespuesta = siguienteId.current + 1;
    siguienteId.current += 2;
    const actualizar = (cambio: (m: Mensaje) => Mensaje) =>
      setMensajes((ms) => ms.map((m) => (m.id === idRespuesta ? cambio(m) : m)));

    setRespondiendo(true);
    setMensajes((ms) => [
      ...ms,
      { id: idRespuesta - 1, rol: "usuario", partes: [{ tipo: "texto", texto }] },
      { id: idRespuesta, rol: "asistente", partes: [] },
    ]);

    try {
      let terminado = false;
      for await (const evento of preguntar(texto, conversacion.current, control.signal)) {
        if (evento.type === "conversation") conversacion.current = evento.id;
        else if (evento.type === "done") terminado = true;
        else if (evento.type === "error") throw new Error(evento.message);
        else actualizar((m) => ({ ...m, partes: aplicar(m.partes, evento) }));
      }
      if (!terminado) throw new Error("Se ha cortado la conexión con el servidor.");
    } catch (error) {
      const aviso: Mensaje["aviso"] = control.signal.aborted
        ? { tipo: "info", texto: "Respuesta detenida." }
        : { tipo: "error", texto: (error as Error).message };
      actualizar((m) => ({ ...m, partes: cerrarTools(m.partes), aviso }));
    } finally {
      // Tras "Nueva conversación" puede haber ya otra respuesta en marcha
      if (cancelacion.current === control) {
        cancelacion.current = null;
        setRespondiendo(false);
      }
    }
  }

  function detener(): void {
    cancelacion.current?.abort();
  }

  function reiniciar(): void {
    detener();
    cancelacion.current = null;
    conversacion.current = undefined;
    setRespondiendo(false);
    setMensajes([]);
  }

  return { mensajes, respondiendo, enviar, detener, reiniciar };
}

type EventoContenido = Extract<EventoChat, { type: "text" | "tool_start" | "tool_end" }>;

function aplicar(partes: Parte[], evento: EventoContenido): Parte[] {
  switch (evento.type) {
    case "text": {
      const ultima = partes.at(-1);
      return ultima?.tipo === "texto"
        ? [...partes.slice(0, -1), { ...ultima, texto: ultima.texto + evento.text }]
        : [...partes, { tipo: "texto", texto: evento.text }];
    }
    case "tool_start":
      return [...partes, { tipo: "tool", id: evento.id, nombre: evento.name, estado: "en_curso" }];
    case "tool_end":
      return partes.map((p) =>
        p.tipo === "tool" && p.id === evento.id ? { ...p, estado: evento.ok ? "ok" : "error" } : p,
      );
  }
}

/** Si la respuesta se corta, ninguna consulta debe quedarse girando. */
function cerrarTools(partes: Parte[]): Parte[] {
  return partes.map((p) => (p.tipo === "tool" && p.estado === "en_curso" ? { ...p, estado: "error" } : p));
}
