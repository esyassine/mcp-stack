import { afterEach, expect, test, vi } from "vitest";
import { preguntar, type EventoChat } from "../src/api";
import { servidorFalso } from "./servidor-falso";

afterEach(() => vi.unstubAllGlobals());

const leer = async () => {
  const eventos: EventoChat[] = [];
  for await (const e of preguntar("hola", undefined, new AbortController().signal)) eventos.push(e);
  return eventos;
};

test("junta los eventos aunque la red los parta, incluso a mitad de una letra", async () => {
  const servidor = servidorFalso();
  const leido = leer();
  await vi.waitFor(() => servidor.bytes(new Uint8Array()));
  const todo = new TextEncoder().encode('data: {"type":"text","text":"año"}\n\ndata: {"type":"done"}\n\n');
  for (const byte of todo) servidor.bytes(new Uint8Array([byte]));
  servidor.cerrar();
  expect(await leido).toEqual([{ type: "text", text: "año" }, { type: "done" }]);
});

test("enseña el error del servidor o, si no lo explica, uno genérico", async () => {
  vi.stubGlobal("fetch", async () => Response.json({ error: "La conversación no existe." }, { status: 404 }));
  await expect(leer()).rejects.toThrow("La conversación no existe.");
  vi.stubGlobal("fetch", async () => new Response("<html>", { status: 502 }));
  await expect(leer()).rejects.toThrow("El servidor del chat no responde.");
});
