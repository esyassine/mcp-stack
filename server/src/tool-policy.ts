import type { Tool } from "@modelcontextprotocol/sdk/types.js";

/**
 * El chat solo usa las tools marcadas como solo lectura (soloLectura: true en
 * mcp-server). Las demás quedan fuera hasta que la UI pida confirmación (fase 4).
 *
 * Esto se fía de lo que declara el MCP server: conecta solo servidores propios.
 */
export function toolPermitida(tool: Tool): boolean {
  return tool.annotations?.readOnlyHint === true;
}
