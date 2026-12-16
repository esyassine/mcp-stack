import type { Mensaje } from "./llm/tipos.js";

/** Una pregunta con todo lo que generó: tools, resultados y respuesta. */
export type Intercambio = Mensaje[];

export const CADUCIDAD_MS = 2 * 60 * 60 * 1000;

/** Dónde se guardan las conversaciones. Caducan tras CADUCIDAD_MS sin uso. */
export interface Almacen {
  /** Para el log de arranque. */
  readonly nombre: string;
  leer(id: string): Promise<Intercambio[] | undefined>;
  guardar(id: string, intercambios: Intercambio[]): Promise<void>;
  /**
   * Reserva la conversación, para que no se generen dos respuestas a la vez. Devuelve
   * la función que la libera, o undefined si ya estaba reservada.
   */
  reservar(id: string): Promise<(() => Promise<void>) | undefined>;
  cerrar(): Promise<void>;
}

/** Sin configurar nada. Se pierden al reiniciar y no se comparten entre instancias. */
export class AlmacenMemoria implements Almacen {
  readonly nombre = "en memoria";
  private readonly conversaciones = new Map<string, { intercambios: Intercambio[]; ultimoUso: number }>();
  private readonly reservadas = new Set<string>();

  async leer(id: string): Promise<Intercambio[] | undefined> {
    return this.conversaciones.get(id)?.intercambios;
  }

  async guardar(id: string, intercambios: Intercambio[]): Promise<void> {
    const limite = Date.now() - CADUCIDAD_MS;
    for (const [otra, { ultimoUso }] of this.conversaciones) {
      if (ultimoUso < limite && !this.reservadas.has(otra)) this.conversaciones.delete(otra);
    }
    this.conversaciones.set(id, { intercambios, ultimoUso: Date.now() });
  }

  async reservar(id: string): Promise<(() => Promise<void>) | undefined> {
    if (this.reservadas.has(id)) return undefined;
    this.reservadas.add(id);
    return async () => void this.reservadas.delete(id);
  }

  async cerrar(): Promise<void> {}
}

/**
 * Añade un intercambio. Si la conversación pasa de `max` caracteres, olvida los más
 * antiguos hasta quedarse en la mitad: recortar un poco en cada pregunta invalidaría
 * siempre la caché del proveedor. Se quitan enteros, para no separar una tool de su resultado.
 */
export function anadir(anteriores: Intercambio[], nuevo: Intercambio, max: number): Intercambio[] {
  const intercambios = [...anteriores, nuevo];
  const tamanos = intercambios.map((i) => JSON.stringify(i).length);
  let total = tamanos.reduce((a, b) => a + b, 0);
  if (total <= max) return intercambios;

  let sobran = 0;
  while (total > max / 2 && sobran < intercambios.length - 1) total -= tamanos[sobran++]!;
  console.log(`[chat] Conversación demasiado larga: se olvidan las ${sobran} preguntas más antiguas`);
  return intercambios.slice(sobran);
}
