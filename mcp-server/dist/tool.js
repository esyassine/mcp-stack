import { z } from "zod";
/** Se encarga de validar la entrada, del formato MCP, de los errores y del log. */
export function definirTool(def) {
    const esquema = z.object(def.entrada);
    return {
        nombre: def.nombre,
        registrar: (server, config) => {
            server.registerTool(def.nombre, {
                description: def.descripcion,
                inputSchema: esquema,
                annotations: { readOnlyHint: def.soloLectura },
            }, async (entrada, { signal }) => {
                const inicio = Date.now();
                try {
                    const resultado = await def.ejecutar(entrada, { config, signal });
                    console.log(`[tool] ${def.nombre} ok (${Date.now() - inicio} ms)`);
                    const texto = typeof resultado === "string" ? resultado : JSON.stringify(resultado ?? null, null, 2);
                    return { content: [{ type: "text", text: texto }] };
                }
                catch (error) {
                    console.error(`[tool] ${def.nombre} falló (${Date.now() - inicio} ms):`, error);
                    // El LLM recibe el mensaje para poder explicarlo
                    return { content: [{ type: "text", text: `Error: ${error.message}` }], isError: true };
                }
            });
        },
    };
}
