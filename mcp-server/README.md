# mcp-server

MCP server propio (Streamable HTTP). Cada tool es un archivo en `src/tools`. Es parte de [mcp-ui](../README.md), pero también sirve para otros clientes MCP, como VS Code o Claude Code.

## Arrancar

```bash
npm install
npm run dev            # se reinicia solo al guardar
```

Queda en http://127.0.0.1:3080/mcp. Funciona sin `.env`; para cambiar algo, `cp .env.example .env`.

```bash
npm run probar                                   # lista las tools
npm run probar -- saludar '{"nombre":"Ana"}'     # ejecuta una, sin LLM
```

## Crear una tool

1. Crea `src/tools/contar-pedidos.ts`:

```ts
import { z } from "zod";
import { obtenerJson } from "../http.js";
import { definirTool } from "../tool.js";

export const contarPedidos = definirTool({
  nombre: "contar_pedidos",
  descripcion: "Cuenta los pedidos de un día. Úsala cuando pregunten por el número de pedidos.",
  entrada: {
    fecha: z.string().describe("Fecha en formato YYYY-MM-DD"),
  },
  soloLectura: true,
  ejecutar: async ({ fecha }, { config, signal }) => {
    const url = new URL("/pedidos", config.PEDIDOS_URL);
    url.searchParams.set("fecha", fecha);
    const pedidos = await obtenerJson<unknown[]>(url, signal);
    return { fecha, total: pedidos.length };
  },
});
```

2. Añádela a la lista de `src/tools/index.ts`.
3. Si necesita configuración, como `PEDIDOS_URL`, añádela en `src/config.ts` y en `.env.example`.

Consejos:

- El LLM elige la tool por su `descripcion`: di qué hace y cuándo usarla.
- Devuelve solo los datos necesarios. Todo lo que devuelvas lo lee el LLM, y cuenta como coste.
- Pon `soloLectura: false` si envía, crea, cambia o borra algo, y no mezcles consultar y enviar en la misma tool. El chat bloquea las que tienen `false`.
- Si algo falla, lanza un `Error` con un mensaje claro: le llega al LLM. No incluyas contraseñas ni claves.

## Configuración

| Variable | Por defecto | Para qué |
|---|---|---|
| `MCP_NAME` | `mi-mcp-server` | Nombre del servidor |
| `HOST`, `PORT` | `127.0.0.1`, `3080` | Dónde escucha |
| `MCP_TOKEN` | vacío | Contraseña para los clientes. Sin ella no arranca si `HOST` no es local |
| `ALLOWED_HOSTS` | vacío | Dominios de acceso al desplegar |
| `TOOLS_DISABLED` | vacío | Tools que no se publican |
| `FESTIVOS_URL` | `https://date.nager.at` | API de la tool de ejemplo `consultar_festivos` |

## Usarlo desde el chat

El chat (`../server`) ya apunta a este servidor y usa las tools con `soloLectura: true`. Una tool nueva aparece sin tocar nada más. Si pones `MCP_TOKEN`, pon el mismo en `../server/.env`.

## Usarlo desde VS Code

En `.vscode/mcp.json`:

```json
{
  "servers": {
    "mi-mcp-server": { "type": "http", "url": "http://127.0.0.1:3080/mcp" }
  }
}
```

Otros clientes no bloquean las tools con `soloLectura: false` como hace el chat.

## Más

- Tests: `npm test`. Añade los tuyos en `test/`.
- Qué hace cada archivo: [docs/como-funciona.md](../docs/como-funciona.md)
- Errores: [docs/problemas.md](../docs/problemas.md)
