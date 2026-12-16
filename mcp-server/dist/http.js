/** GET de un JSON con límite de tiempo y errores legibles. */
export async function obtenerJson(url, signal, limiteMs = 10_000) {
    const { host, pathname } = new URL(url);
    const limite = AbortSignal.timeout(limiteMs);
    try {
        const res = await fetch(url, { signal: AbortSignal.any([signal, limite]) });
        if (!res.ok)
            throw new Error(`${host}${pathname} ha respondido ${res.status}`);
        return (await res.json());
    }
    catch (error) {
        if (limite.aborted)
            throw new Error(`${host} no ha respondido en ${limiteMs / 1000} s`, { cause: error });
        if (error instanceof TypeError)
            throw new Error(`No se puede conectar con ${host}`, { cause: error });
        throw error;
    }
}
