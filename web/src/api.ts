/** Eventos que envía el server por SSE (ver server/src/app.ts). */
export type EventoChat =
  | { type: "conversation"; id: string }
  | { type: "text"; text: string }
  | { type: "tool_start"; id: string; name: string }
  | { type: "tool_end"; id: string; name: string; ok: boolean }
  | { type: "done" }
  | { type: "error"; message: string };

/**
 * Envía una pregunta y va entregando los eventos según llegan. Se usa fetch y no
 * EventSource porque EventSource no permite hacer POST.
 */
export async function* preguntar(
  message: string,
  conversationId: string | undefined,
  signal: AbortSignal,
): AsyncGenerator<EventoChat> {
  const res = await fetch("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message, conversationId }),
    signal,
  });
  if (!res.ok || !res.body) {
    const cuerpo = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(cuerpo?.error ?? "El servidor del chat no responde.");
  }

  const lector = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let pendiente = "";
  while (true) {
    const { done, value } = await lector.read();
    if (done) return;
    // Un trozo de red puede traer varios eventos o uno a medias
    const eventos = (pendiente + value).split("\n\n");
    pendiente = eventos.pop()!;
    for (const e of eventos) yield JSON.parse(e.slice("data: ".length)) as EventoChat;
  }
}
