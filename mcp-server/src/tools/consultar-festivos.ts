import { z } from "zod";
import { obtenerJson } from "../http.js";
import { definirTool } from "../tool.js";

interface Festivo {
  date: string;
  localName: string;
  global: boolean;
  counties: string[] | null;
}

/** Ejemplo de tool que llama a una API (pública y sin clave), con la URL en la configuración. */
export const consultarFestivos = definirTool({
  nombre: "consultar_festivos",
  descripcion:
    "Consulta los festivos de un año en un país. Úsala para saber si un día es festivo o cuál es el próximo. " +
    "Devuelve fecha, nombre y si es nacional o de qué regiones. No incluye los festivos locales de cada municipio.",
  entrada: {
    anio: z.number().int().min(2000).max(2100).default(() => new Date().getFullYear()).describe("Año. Por defecto, el actual"),
    pais: z.string().regex(/^[A-Z]{2}$/).default("ES").describe("Código de país de dos letras: ES, FR, PT"),
  },
  soloLectura: true,
  ejecutar: async ({ anio, pais }, { config, signal }) => {
    const festivos = await obtenerJson<Festivo[]>(new URL(`/api/v3/PublicHolidays/${anio}/${pais}`, config.FESTIVOS_URL), signal);
    // Solo lo que necesita el LLM, no la respuesta entera
    return festivos.map((f) => ({ fecha: f.date, nombre: f.localName, ambito: f.global ? "nacional" : (f.counties ?? []).join(", ") }));
  },
});
