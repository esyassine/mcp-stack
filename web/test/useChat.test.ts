// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { useChat } from "../src/useChat";
import { servidorFalso } from "./servidor-falso";

let servidor: ReturnType<typeof servidorFalso>;

beforeEach(() => {
  servidor = servidorFalso();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** Envía una pregunta y espera a que el servidor la reciba y empiece a responder. */
async function preguntar(texto: string, id = "c1") {
  const { result } = renderHook(() => useChat());
  await act(async () => void result.current.enviar(texto));
  await act(async () => servidor.eventos({ type: "conversation", id }));
  return result;
}

test("junta el texto y enseña el estado de las tools", async () => {
  const chat = await preguntar("¿festivos?");
  expect(chat.current.respondiendo).toBe(true);

  await act(async () => servidor.eventos({ type: "tool_start", id: "t1", name: "consultar_festivos" }));
  await waitFor(() => expect(chat.current.mensajes[1]!.partes).toEqual([{ tipo: "tool", id: "t1", nombre: "consultar_festivos", estado: "en_curso" }]));

  await act(async () => {
    servidor.eventos({ type: "tool_end", id: "t1", name: "consultar_festivos", ok: true }, { type: "text", text: "Hay " }, { type: "text", text: "14" }, { type: "done" });
    servidor.cerrar();
  });
  await waitFor(() => expect(chat.current.respondiendo).toBe(false));
  expect(chat.current.mensajes[1]!.partes).toEqual([
    { tipo: "tool", id: "t1", nombre: "consultar_festivos", estado: "ok" },
    { tipo: "texto", texto: "Hay 14" },
  ]);
  expect(chat.current.mensajes[1]!.aviso).toBeUndefined();
});

test("Detener conserva el texto, cierra las tools y sigue en la misma conversación", async () => {
  const chat = await preguntar("¿stock?");
  await act(async () => servidor.eventos({ type: "text", text: "Miro" }, { type: "tool_start", id: "t1", name: "consultar_stock" }));
  await waitFor(() => expect(chat.current.mensajes[1]!.partes).toHaveLength(2));
  await act(async () => chat.current.detener());

  await waitFor(() => expect(chat.current.respondiendo).toBe(false));
  expect(chat.current.mensajes[1]!.partes).toEqual([
    { tipo: "texto", texto: "Miro" },
    { tipo: "tool", id: "t1", nombre: "consultar_stock", estado: "error" },
  ]);
  expect(chat.current.mensajes[1]!.aviso).toEqual({ tipo: "info", texto: "Respuesta detenida." });

  await act(async () => void chat.current.enviar("continúa"));
  expect(servidor.peticion(1)).toEqual({ message: "continúa", conversationId: "c1" });
});

test("avisa si el servidor da un error o corta la conexión", async () => {
  const chat = await preguntar("uno");
  await act(async () => servidor.eventos({ type: "error", message: "Sin saldo" }));
  await waitFor(() => expect(chat.current.mensajes[1]!.aviso).toEqual({ tipo: "error", texto: "Sin saldo" }));

  await act(async () => void chat.current.enviar("dos"));
  await act(async () => servidor.cerrar());
  await waitFor(() => expect(chat.current.mensajes[3]!.aviso?.texto).toMatch(/cortado la conexión/));
});

test("Nueva conversación a media respuesta empieza de cero", async () => {
  const chat = await preguntar("uno");
  await act(async () => chat.current.reiniciar());
  expect(chat.current.mensajes).toEqual([]);

  await act(async () => void chat.current.enviar("dos"));
  expect(servidor.peticion(1)).toEqual({ message: "dos" });
  // El final de la respuesta anterior no debe dar por acabada la nueva
  expect(chat.current.respondiendo).toBe(true);
  expect(chat.current.mensajes).toHaveLength(2);
});
