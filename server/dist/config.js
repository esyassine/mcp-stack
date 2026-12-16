import "dotenv/config";
/** Un valor mal escrito es un error: si no, el límite dejaría de aplicarse sin avisar. */
function entero(variable, porDefecto) {
    const valor = Number(process.env[variable] || porDefecto);
    if (!Number.isInteger(valor) || valor < 1)
        throw new Error(`${variable} tiene que ser un número entero mayor que 0.`);
    return valor;
}
/** Sin esta comprobación, una errata se tomaría como el nombre de un servidor. */
function urlRedis() {
    const url = process.env.REDIS_URL || undefined;
    if (url && !/^rediss?:\/\//.test(url))
        throw new Error("REDIS_URL tiene que empezar por redis:// o rediss://.");
    return url;
}
/** La configuración de cada LLM está en llm/index.ts. */
export const config = {
    mcpUrl: process.env.MCP_URL || "http://127.0.0.1:3080/mcp",
    mcpToken: process.env.MCP_TOKEN || undefined,
    host: process.env.HOST || "127.0.0.1",
    port: Number(process.env.PORT || "3070"),
    redisUrl: urlRedis(),
    limites: {
        historial: entero("MAX_HISTORIAL", 200_000),
        resultado: entero("MAX_RESULTADO", 50_000),
    },
};
