export const CADUCIDAD_MS = 2 * 60 * 60 * 1000;
/** Sin configurar nada. Se pierden al reiniciar y no se comparten entre instancias. */
export class AlmacenMemoria {
    nombre = "en memoria";
    conversaciones = new Map();
    reservadas = new Set();
    async leer(id) {
        return this.conversaciones.get(id)?.intercambios;
    }
    async guardar(id, intercambios) {
        const limite = Date.now() - CADUCIDAD_MS;
        for (const [otra, { ultimoUso }] of this.conversaciones) {
            if (ultimoUso < limite && !this.reservadas.has(otra))
                this.conversaciones.delete(otra);
        }
        this.conversaciones.set(id, { intercambios, ultimoUso: Date.now() });
    }
    async reservar(id) {
        if (this.reservadas.has(id))
            return undefined;
        this.reservadas.add(id);
        return async () => void this.reservadas.delete(id);
    }
    async cerrar() { }
}
/**
 * Añade un intercambio. Si la conversación pasa de `max` caracteres, olvida los más
 * antiguos hasta quedarse en la mitad: recortar un poco en cada pregunta invalidaría
 * siempre la caché del proveedor. Se quitan enteros, para no separar una tool de su resultado.
 */
export function anadir(anteriores, nuevo, max) {
    const intercambios = [...anteriores, nuevo];
    const tamanos = intercambios.map((i) => JSON.stringify(i).length);
    let total = tamanos.reduce((a, b) => a + b, 0);
    if (total <= max)
        return intercambios;
    let sobran = 0;
    while (total > max / 2 && sobran < intercambios.length - 1)
        total -= tamanos[sobran++];
    console.log(`[chat] Conversación demasiado larga: se olvidan las ${sobran} preguntas más antiguas`);
    return intercambios.slice(sobran);
}
