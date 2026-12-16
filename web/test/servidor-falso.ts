import { vi } from "vitest";

/** Sustituye fetch por un servidor que el test controla: envía bytes cuando se le pide. */
export function servidorFalso() {
  const codificador = new TextEncoder();
  let salida!: ReadableStreamDefaultController<Uint8Array>;
  const fetchFalso = vi.fn(async (_url: string, init: RequestInit) => {
    const body = new ReadableStream<Uint8Array>({ start: (c) => void (salida = c) });
    init.signal?.addEventListener("abort", () => salida.error(new DOMException("Cancelado", "AbortError")));
    return new Response(body, { status: 200 });
  });
  vi.stubGlobal("fetch", fetchFalso);

  return {
    bytes: (b: Uint8Array) => salida.enqueue(b),
    eventos: (...eventos: object[]) => salida.enqueue(codificador.encode(eventos.map((e) => `data: ${JSON.stringify(e)}\n\n`).join(""))),
    cerrar: () => salida.close(),
    /** Lo que ha enviado el navegador en la petición número n. */
    peticion: (n: number) => JSON.parse(String(fetchFalso.mock.calls[n]![1].body)) as { message: string; conversationId?: string },
  };
}
