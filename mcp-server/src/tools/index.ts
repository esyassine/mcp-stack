import type { ToolRegistrable } from "../tool.js";
import { consultarFestivos } from "./consultar-festivos.js";
import { saludar } from "./saludar.js";

/** Las tools que publica el servidor. Cada tool nueva se añade aquí. */
export const tools: ToolRegistrable[] = [saludar, consultarFestivos];
