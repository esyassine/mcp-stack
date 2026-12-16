# mcp-ui

Chat que responde preguntas usando las tools de tu propio MCP server.

```
web (pantalla)  →  server (backend)  →  LLM: decide qué tool usar y redacta la respuesta
                                     →  mcp-server: ejecuta la tool y devuelve los datos
```

| Carpeta | Qué es | Dirección |
|---|---|---|
| `mcp-server/` | Tus tools. Aquí es donde más trabajarás | http://127.0.0.1:3080/mcp |
| `server/` | Backend: une la pantalla, el LLM y las tools | http://127.0.0.1:3070 |
| `web/` | La pantalla del chat. La sirve `server/` | |

## Contenido

1. [Instalar](#1-instalar)
2. [Arrancar y parar](#2-arrancar-y-parar)
3. [Usar el chat](#3-usar-el-chat)
4. [Usarlo con un LLM](#4-usarlo-con-un-llm)
5. [Crear una tool](#5-crear-una-tool)
6. [Comandos](#6-comandos)
7. [Configuración](#7-configuración)
8. [Personalizar el chat](#8-personalizar-el-chat)
9. [Docker](#9-docker)

Más detalle: [cómo funciona por dentro](docs/como-funciona.md) · [LLM](docs/llm.md) · [tools](mcp-server/README.md) · [problemas frecuentes](docs/problemas.md)

## 1. Instalar

Si prefieres no instalar Node, ve a [Docker](#9-docker).

Necesitas Node 20 o superior (`node -v`). Solo la primera vez, desde `mcp-ui`:

```bash
(cd mcp-server && npm install)
(cd server && npm install)
(cd web && npm install && npm run build)
```

No hace falta configurar nada para el modo demo.

## 2. Arrancar y parar

Necesitas **dos terminales abiertas a la vez**, las dos desde `mcp-ui`.

**Terminal 1, las tools:**

```bash
cd mcp-server
npm run dev
```

```
[mcp] mi-mcp-server en http://127.0.0.1:3080/mcp (sin token)
[mcp] Tools: saludar, consultar_festivos
```

**Terminal 2, el chat:**

```bash
cd server
npm run demo
```

```
[server] http://127.0.0.1:3070 | MCP: http://127.0.0.1:3080/mcp | LLM: demo (sin IA)
```

Abre **http://127.0.0.1:3070** en el navegador.

Para parar, pulsa `Ctrl+C` en cada terminal. Si cierras la terminal 1, el chat dirá "No se puede conectar con el MCP server": vuelve a arrancarla y repite la pregunta, sin reiniciar el chat.

## 3. Usar el chat

- Escribe y pulsa **Enter** para enviar. **Mayús+Enter** añade una línea.
- **Detener** corta una respuesta a medias. Lo escrito hasta ahí se recuerda: puedes seguir con "continúa".
- **Nueva conversación** empieza de cero.
- Encima de cada respuesta se ve qué tools se han consultado y si alguna ha fallado.

### En modo demo

No hay IA: el chat busca el nombre de una tool en tu mensaje y enseña los datos tal cual.

| Escribe | Qué hace |
|---|---|
| `¿Qué puedes hacer?` | Lista las tools |
| `saludar nombre=Ana` | Ejecuta `saludar` |
| `saludar nombre="Ana López" formal=true` | Con comillas si el dato lleva espacios |
| `festivos` | Festivos de España de este año |
| `festivos anio=2027 pais=FR` | Con otros datos |

### Con un LLM

Pregunta con normalidad: "¿Cuál es el próximo festivo en Madrid?". El LLM elige la tool, rellena los datos y redacta la respuesta. También recuerda lo anterior de la conversación.

## 4. Usarlo con un LLM

En `server/`:

```bash
cp .env.example .env     # solo la primera vez
```

Edita `.env`: pon el proveedor y rellena su bloque. Por ejemplo, para Claude, quita el `#` de la línea de la clave:

```env
LLM_PROVIDER=claude
ANTHROPIC_API_KEY=tu_clave
```

O para Ollama, sin clave:

```env
LLM_PROVIDER=ollama
OLLAMA_MODEL=qwen3:4b        # antes: ollama pull qwen3:4b
```

Arranca con `npm run dev` en vez de `npm run demo`, que siempre usa la demo.

Opciones: `demo`, `claude`, `ollama`, `openai`, `azure`, `gemini`, `mistral`, `bedrock`, `vertex`, `foundry` y `compatible`. Qué necesita cada una: [docs/llm.md](docs/llm.md).

> Salvo con `demo` y con modelos locales de Ollama, las preguntas y los datos de las tools se envían al proveedor. Confirma que la empresa lo permite antes de usar datos internos.

## 5. Crear una tool

1. Crea `mcp-server/src/tools/sumar.ts`:

```ts
import { z } from "zod";
import { definirTool } from "../tool.js";

export const sumar = definirTool({
  nombre: "sumar",
  descripcion: "Suma dos números. Úsala cuando pidan una suma.",
  entrada: {
    a: z.number().describe("Primer número"),
    b: z.number().describe("Segundo número"),
  },
  soloLectura: true,
  ejecutar: ({ a, b }) => `${a} + ${b} = ${a + b}`,
});
```

2. Añádela en `mcp-server/src/tools/index.ts`:

```ts
import { sumar } from "./sumar.js";

export const tools: ToolRegistrable[] = [saludar, consultarFestivos, sumar];
```

3. Pruébala sin el chat, en `mcp-server/`:

```bash
npm run probar -- sumar '{"a":2,"b":3}'
```

4. Pruébala en el chat: `sumar a=2 b=3`.

Con `npm run dev`, los cambios se recargan al guardar. El chat solo usa tools con `soloLectura: true`. Cómo llamar a una API y otros consejos: [mcp-server/README.md](mcp-server/README.md).

## 6. Comandos

Se ejecutan dentro de cada carpeta.

### `mcp-server/`

| Comando | Qué hace |
|---|---|
| `npm run dev` | Arranca y se recarga al guardar |
| `npm run probar` | Lista las tools. Necesita el servidor en marcha |
| `npm run probar -- saludar '{"nombre":"Ana"}'` | Ejecuta una tool |
| `npm test` | Tests |

### `server/`

| Comando | Qué hace |
|---|---|
| `npm run demo` | Arranca sin IA |
| `npm run dev` | Arranca con el LLM del `.env` y se recarga al guardar |
| `LLM_PROVIDER=ollama npm run dev` | Prueba otro LLM sin editar el `.env` |
| `npm run mcp:check` | Muestra qué tools puede usar el chat |
| `npm test` | Tests |

### `web/`

| Comando | Qué hace |
|---|---|
| `npm run build` | Compila la pantalla. Hazlo después de cada cambio |
| `npm run dev` | Pantalla con recarga automática en http://127.0.0.1:5173. Necesita `server` en marcha |
| `npm test` | Tests |

Las tres tienen también `npm run typecheck` y `npm run build`. En `mcp-server/` y `server/`, `npm start` arranca lo compilado.

## 7. Configuración

Cada servidor lee su propio `.env`, que se crea copiando `.env.example`. Es opcional, no se sube a git y solo se lee al arrancar.

| Archivo | Variables principales |
|---|---|
| `server/.env` | `LLM_PROVIDER` y las claves del LLM, `MCP_URL`, `MCP_TOKEN`, `REDIS_URL`, `MAX_HISTORIAL`, `MAX_RESULTADO`, `HOST`, `PORT` |
| `mcp-server/.env` | `MCP_NAME`, `MCP_TOKEN`, `TOOLS_DISABLED`, `HOST`, `PORT` y las de tus tools |

Si cambias el `PORT` de `mcp-server`, cambia también `MCP_URL` en `server/.env`. Si pones `MCP_TOKEN`, tiene que ser el mismo en los dos.

## 8. Personalizar el chat

| Qué | Dónde | Después |
|---|---|---|
| Instrucciones del asistente | `SYSTEM`, en `server/src/chat-loop.ts` | Nada, se recarga con `npm run dev`. La demo no las usa |
| Preguntas sugeridas | `SUGERENCIAS`, en `web/src/App.tsx` | `npm run build` en `web/` |
| Colores | `web/src/styles.css` y `web/src/main.tsx` | `npm run build` en `web/` |

## 9. Docker

Arranca las dos piezas con un comando, sin instalar Node ni usar dos terminales. Necesitas Docker con Compose: compruébalo con `docker compose version`. Desde `mcp-ui`:

```bash
docker compose up --build
```

Abre **http://127.0.0.1:3070**. Sin configurar nada arranca en modo demo.

| Comando | Qué hace |
|---|---|
| `docker compose up --build -d` | Arranca en segundo plano |
| `docker compose watch` | Arranca y reconstruye al cambiar el código |
| `docker compose ps` | Estado. Los dos deben salir `healthy` |
| `docker compose logs -f` | Ver los mensajes de los servidores |
| `docker compose down` | Para y borra los contenedores |
| `CHAT_PORT=3071 docker compose up` | Usa otro puerto, si el 3070 está ocupado |

**Configuración.** Usa los mismos `server/.env` y `mcp-server/.env`. Si los cambias, repite `docker compose up -d`. `HOST`, `PORT`, `MCP_URL`, `MCP_TOKEN`, `ALLOWED_HOSTS` y `OLLAMA_URL` los fija `compose.yaml`, así que su valor en esos archivos no cuenta.

**Ollama en un contenedor.** Con `LLM_PROVIDER=ollama` en `server/.env`:

```bash
docker compose --profile ollama up --build -d
docker compose exec ollama ollama pull qwen3:4b     # solo la primera vez
```

Si ya tienes Ollama en Windows y usas Docker Desktop:

```bash
OLLAMA_URL=http://host.docker.internal:11434/v1 docker compose up --build
```

**Bedrock y Vertex.** El contenedor no ve las credenciales guardadas en tu equipo (`~/.aws`, `gcloud`). Tienes que pasárselas por variables o montando la carpeta.

**Puertos.** El chat solo se abre desde tu equipo, y `mcp-server` solo es accesible para el chat. Para usar `npm run probar` o `npm run mcp:check`, arranca `mcp-server` con `npm run dev`.

## Estado

Funciona en local, en modo demo. Las imágenes de Docker se han construido y probado en modo demo con `docker run`; falta probar `compose.yaml` con Compose y el contenedor de Ollama. **Todavía no se ha probado con un LLM real**: los proveedores se han comprobado con respuestas simuladas.

Límites actuales:

- **Sin login.** Por eso solo escucha en `127.0.0.1`. No lo despliegues así.
- **Historial en memoria por defecto.** Se pierde al reiniciar `server/` y no se comparte entre instancias. Para evitarlo, define `REDIS_URL`. Ver [conversaciones](docs/como-funciona.md#conversaciones).
- **Memoria limitada.** Al pasar de `MAX_HISTORIAL`, el LLM olvida las preguntas más antiguas, aunque sigan en pantalla.
- **Solo consulta.** Las tools que envían o cambian algo están bloqueadas.

Pendiente:

- [ ] Probar con un LLM real
- [ ] Confirmación en pantalla, para permitir tools que envían o cambian algo
- [ ] Probar el `Jenkinsfile` en Jenkins. Comprueba tipos, tests y compilación; no despliega
- [ ] Producción: login y despliegue
