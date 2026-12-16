import { z } from "zod";
import { definirTool } from "../tool.js";
/** Ejemplo mínimo. Copia este archivo para crear una tool y bórralo cuando no te haga falta. */
export const saludar = definirTool({
    nombre: "saludar",
    descripcion: "Saluda a una persona por su nombre. Sirve para comprobar que el servidor funciona.",
    entrada: {
        nombre: z.string().min(1).describe("Nombre de la persona"),
        formal: z.boolean().default(false).describe("Si es true, saluda de usted"),
    },
    soloLectura: true,
    ejecutar: ({ nombre, formal }) => (formal ? `Buenos días, ${nombre}. ¿Cómo está usted?` : `¡Hola, ${nombre}!`),
});
