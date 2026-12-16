import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, describe, test } from "node:test";
import { AlmacenRedis } from "../src/sessions-redis.js";
import { AlmacenMemoria, anadir, type Almacen, type Intercambio } from "../src/sessions.js";

describe("límite del historial", () => {
  const intercambio = (nombre: string, largo: number): Intercambio => [{ nombre }, { texto: "x".repeat(largo) }];
  const llenar = (largos: Record<string, number>, max: number) =>
    Object.entries(largos).reduce<Intercambio[]>((previos, [n, largo]) => anadir(previos, intercambio(n, largo), max), []);
  const nombres = (intercambios: Intercambio[]) => intercambios.map((i) => (i[0] as { nombre: string }).nombre);

  test("por debajo del límite no se olvida nada", () => {
    assert.deepEqual(nombres(llenar({ a: 100, b: 100, c: 100 }, 1000)), ["a", "b", "c"]);
  });

  test("al pasarse olvida los más antiguos, enteros, hasta la mitad", () => {
    const quedan = llenar({ a: 250, b: 250, c: 250, d: 250 }, 1000);
    assert.deepEqual(nombres(quedan), ["d"]);
    assert.equal(quedan[0]!.length, 2);
  });

  test("el último se conserva aunque él solo pase del límite", () => {
    assert.deepEqual(nombres(llenar({ a: 10, enorme: 5000 }, 1000)), ["enorme"]);
  });
});

/** Lo que tiene que cumplir cualquier almacén. `a` y `b` son dos instancias del servidor. */
function comprobar(a: Almacen, b: Almacen): void {
  test("lo que guarda una instancia lo lee la otra", async () => {
    const id = randomUUID();
    assert.equal(await b.leer(id), undefined);
    await a.guardar(id, []);
    assert.deepEqual(await b.leer(id), []);
    await a.guardar(id, [[{ role: "user", content: "¿año? 😀" }]]);
    assert.deepEqual(await b.leer(id), [[{ role: "user", content: "¿año? 😀" }]]);
  });

  test("solo una puede reservar la conversación", async () => {
    const id = randomUUID();
    const liberar = await a.reservar(id);
    assert.ok(liberar);
    assert.equal(await b.reservar(id), undefined);
    await liberar();
    const otra = await b.reservar(id);
    assert.ok(otra);
    await otra();
  });
}

describe("almacén en memoria", () => {
  const unico = new AlmacenMemoria();
  comprobar(unico, unico);
});

// Necesita un Redis: docker run --rm -p 6379:6379 redis
const url = process.env.TEST_REDIS_URL;
describe("almacén en Redis", { skip: url ? false : "define TEST_REDIS_URL para probarlo" }, () => {
  if (!url) return;
  const a = new AlmacenRedis(url, "prueba");
  const b = new AlmacenRedis(url, "prueba");
  const otroLlm = new AlmacenRedis(url, "otro");
  after(() => Promise.all([a, b, otroLlm].map((x) => x.cerrar())));

  comprobar(a, b);

  test("al cambiar de LLM no se lee un historial en otro formato", async () => {
    const id = randomUUID();
    await a.guardar(id, [["x"]]);
    assert.equal(await otroLlm.leer(id), undefined);
  });
});

test("con Redis apagado falla en vez de quedarse esperando", { timeout: 10_000 }, async () => {
  const apagado = new AlmacenRedis("redis://127.0.0.1:1", "prueba");
  await assert.rejects(apagado.leer("x"));
  await apagado.cerrar();
});
