import "dotenv/config";
import { z } from "zod";

const lista = z
  .string()
  .default("")
  .transform((s) => s.split(",").map((v) => v.trim()).filter(Boolean));

/** Para añadir una variable: una línea aquí y otra en .env.example. */
const esquema = z
  .object({
    MCP_NAME: z.string().default("mi-mcp-server"),
    HOST: z.string().default("127.0.0.1"),
    PORT: z.coerce.number().int().min(1).max(65535).default(3080),
    MCP_TOKEN: z.string().min(16, "usa al menos 16 caracteres").optional(),
    ALLOWED_HOSTS: lista,
    TOOLS_DISABLED: lista,

    // Configuración de tus tools
    FESTIVOS_URL: z.url().default("https://date.nager.at"),
  })
  .refine((c) => c.MCP_TOKEN || ["127.0.0.1", "localhost", "::1"].includes(c.HOST), {
    path: ["MCP_TOKEN"],
    message: "es obligatorio si HOST permite entrar desde fuera de este equipo",
  });

export type Config = z.infer<typeof esquema>;

/** Lanza un error que dice qué variable está mal. Una variable vacía cuenta como no definida. */
export function leerConfig(env: Record<string, string | undefined>): Config {
  const definidas = Object.fromEntries(Object.entries(env).filter(([, v]) => v !== ""));
  const r = esquema.safeParse(definidas);
  if (r.success) return r.data;
  throw new Error(`Configuración no válida:\n${r.error.issues.map((i) => `  ${i.path.join(".")}: ${i.message}`).join("\n")}`);
}
