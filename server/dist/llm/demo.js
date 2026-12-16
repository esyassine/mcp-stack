import { setTimeout as esperar } from "node:timers/promises";
/**
 * Sin IA: busca en la pregunta el nombre de una tool y enseña lo que devuelve.
 * Vale para cualquier tool de mcp-server. Los datos se escriben así: saludar nombre=Ana
 */
export class LlmDemo {
    nombre = "demo (sin IA)";
    mensajeUsuario(_contexto, pregunta) {
        return { pregunta };
    }
    mensajeAsistente(texto) {
        return { salida: texto };
    }
    mensajesResultados(resultados) {
        return [{ resultados }];
    }
    async turno({ tools, mensajes, alTexto, alUso, signal }) {
        alUso?.({ entrada: 0, cache: 0, salida: 0 });
        const ultimo = mensajes.at(-1);
        const salida = "resultados" in ultimo ? ultimo.resultados.map((r) => formatear(r.texto)).join("\n\n") : interpretar(ultimo.pregunta, tools);
        if (typeof salida !== "string")
            return { mensaje: { salida }, peticiones: [salida] };
        for (const trozo of `**Modo demo, sin IA.**\n\n${salida}`.match(/[^]{1,12}/g) ?? []) {
            await esperar(15, undefined, { signal });
            alTexto(trozo);
        }
        return { mensaje: { salida }, peticiones: [] };
    }
    explicarError() {
        return undefined;
    }
}
/** La tool que hay que ejecutar o, si no está claro, un texto que explica cómo pedirla. */
function interpretar(pregunta, tools) {
    const palabras = raices(pregunta);
    const puntos = (t) => raices(t.name).filter((r) => palabras.includes(r)).length;
    const tool = tools.toSorted((a, b) => puntos(b) - puntos(a))[0];
    if (!tool)
        return "El MCP server no tiene ninguna tool de solo lectura.";
    if (puntos(tool) === 0) {
        return `Nombra una de estas tools en tu mensaje:\n\n${tools.map((t) => `- \`${t.name}\`: ${t.description}`).join("\n")}`;
    }
    const { properties = {}, required = [] } = tool.inputSchema;
    const argumentos = {};
    for (const [, campo, conComillas, suelto] of pregunta.matchAll(/(\w+)=(?:"([^"]*)"|(\S+))/g)) {
        const esquema = properties[campo];
        if (esquema)
            argumentos[campo] = convertir(conComillas ?? suelto, esquema.type);
    }
    const faltan = required.filter((r) => !(r in argumentos));
    if (faltan.length > 0) {
        return `Para usar \`${tool.name}\` faltan datos. Escríbelo así: \`${tool.name} ${faltan.map((f) => `${f}=...`).join(" ")}\``;
    }
    return { id: tool.name, nombre: tool.name, argumentos };
}
/** Principio de cada palabra larga, sin acentos: "festivos" y "festivo" coinciden. */
function raices(texto) {
    const limpio = texto.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
    return (limpio.match(/[a-z]{4,}/g) ?? []).map((p) => p.slice(0, 5));
}
function convertir(valor, tipo) {
    if (tipo === "number" || tipo === "integer")
        return Number(valor);
    if (tipo === "boolean")
        return valor === "true";
    return valor;
}
/** Los JSON se enseñan como tabla; el resto de respuestas, tal cual. */
function formatear(texto) {
    let datos;
    try {
        datos = JSON.parse(texto);
    }
    catch {
        return texto;
    }
    if (Array.isArray(datos) && datos.length > 0 && datos.every(esObjeto)) {
        const columnas = Object.keys(datos[0]);
        return tabla(columnas, datos.map((d) => columnas.map((c) => d[c])));
    }
    return esObjeto(datos) ? tabla(["Campo", "Valor"], Object.entries(datos)) : texto;
}
function tabla(columnas, filas) {
    const fila = (celdas) => `| ${celdas.map((c) => (typeof c === "object" ? JSON.stringify(c) : String(c)).replaceAll("|", "\\|")).join(" | ")} |`;
    return [fila(columnas), fila(columnas.map(() => "---")), ...filas.map(fila)].join("\n");
}
function esObjeto(v) {
    return typeof v === "object" && v !== null && !Array.isArray(v);
}
