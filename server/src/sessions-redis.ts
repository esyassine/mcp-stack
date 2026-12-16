import { randomUUID } from "node:crypto";
import { Redis } from "ioredis";
import { CADUCIDAD_MS, type Almacen, type Intercambio } from "./sessions.js";

/** Si la instancia que responde se apaga, la reserva se libera sola en este tiempo. */
const RESERVA_MS = 30_000;

// Solo toca la reserva quien la hizo: puede haber caducado y ser ya de otra instancia
const LIBERAR = `if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("del", KEYS[1]) end return 0`;
const RENOVAR = `if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("pexpire", KEYS[1], ARGV[2]) end return 0`;

/** Para tener varias instancias, o que se apagan solas: todas leen y escriben en el mismo Redis. */
export class AlmacenRedis implements Almacen {
  readonly nombre = "en Redis";
  private readonly redis: Redis;

  /**
   * `llm` forma parte de la clave porque cada proveedor guarda los mensajes en su formato:
   * al cambiar de LLM se empieza de cero en vez de enviarle un historial que no entiende.
   */
  constructor(
    url: string,
    private readonly llm: string,
  ) {
    // Con Redis caído, falla en unos segundos en vez de dejar al usuario esperando
    this.redis = new Redis(url, { maxRetriesPerRequest: 2, connectTimeout: 5000 });
    this.redis.on("error", (error: Error) => console.error(`[redis] ${error.message}`));
  }

  async leer(id: string): Promise<Intercambio[] | undefined> {
    const json = await this.redis.get(this.clave("conversacion", id));
    return json ? (JSON.parse(json) as Intercambio[]) : undefined;
  }

  async guardar(id: string, intercambios: Intercambio[]): Promise<void> {
    await this.redis.set(this.clave("conversacion", id), JSON.stringify(intercambios), "PX", CADUCIDAD_MS);
  }

  async reservar(id: string): Promise<(() => Promise<void>) | undefined> {
    const clave = this.clave("reserva", id);
    const dueno = randomUUID();
    if ((await this.redis.set(clave, dueno, "PX", RESERVA_MS, "NX")) === null) return undefined;

    const avisar = (error: Error) => console.error(`[redis] Reserva de ${id}: ${error.message}`);
    const renovacion = setInterval(() => void this.redis.eval(RENOVAR, 1, clave, dueno, RESERVA_MS).catch(avisar), RESERVA_MS / 3);
    return async () => {
      clearInterval(renovacion);
      await this.redis.eval(LIBERAR, 1, clave, dueno).catch(avisar); // si falla, caduca sola
    };
  }

  async cerrar(): Promise<void> {
    this.redis.disconnect();
  }

  private clave(tipo: "conversacion" | "reserva", id: string): string {
    return `mcp-ui:${tipo}:${this.llm}:${id}`;
  }
}
