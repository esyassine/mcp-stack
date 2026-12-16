# Cómo funciona

## La idea

Un LLM solo recibe y devuelve texto: no puede conectarse a tus sistemas ni ejecutar nada. Lo que sí puede hacer es responder "necesito que ejecutes esta tool con estos datos". `server/` es quien la ejecuta y le devuelve el resultado.

| Pieza | Responsabilidad |
|---|---|
| `web/` | Enseñar la conversación. No conoce ni el LLM ni las tools |
| `server/` | Llevar los mensajes de un lado a otro y controlar qué se permite |
| LLM | Decidir qué tool hace falta y redactar la respuesta |
| `mcp-server/` | Saber consultar cada cosa |

## Una pregunta, paso a paso

"¿Qué festivos quedan este año?"

1. `web` envía la pregunta a `server`.
2. `server` pide a `mcp-server` la lista de tools y se queda con las de solo lectura.
3. `server` envía al LLM las instrucciones, la conversación, la pregunta y la lista de tools.
4. El LLM responde: "ejecuta `consultar_festivos`".
5. `server` la ejecuta en `mcp-server`, que llama a la API y devuelve los datos.
6. `server` envía esos datos al LLM.
7. El LLM redacta la respuesta, que llega a `web` según se escribe.

Los pasos 4 a 6 se repiten si el LLM necesita más tools, con un máximo de 8 llamadas al LLM por pregunta. Si pide varias tools a la vez, se ejecutan en paralelo. Todo este recorrido está en `ejecutarChat`, en [`server/src/chat-loop.ts`](../server/src/chat-loop.ts): es el mejor sitio para empezar a leer.

Si una tool falla, el error se envía al LLM para que lo explique. Si falla el LLM, el usuario ve un aviso y esa pregunta no se guarda en la conversación. Si el usuario la detiene, sí se guarda, con el texto escrito hasta ese momento.

## Conversaciones

Sin configurar nada se guardan en la memoria de `server/`. Con varias instancias, o en plataformas que las apagan solas como Vercel, cada una tendría las suyas y el chat diría a ratos "La conversación no existe o ha caducado". Para que las compartan, define `REDIS_URL` en todas.

Para probarlo en local:

```bash
docker run --rm -p 6379:6379 redis
REDIS_URL=redis://127.0.0.1:6379 npm run dev     # en server/, en otra terminal
```

- Redis guarda las preguntas, las respuestas y los datos de las tools, y los borra tras 2 horas sin uso. Con datos internos, usa uno con contraseña y TLS (`rediss://`), y confirma que la empresa permite guardarlos ahí.
- Mientras se genera una respuesta, la conversación queda reservada en Redis, para que otra instancia no responda a la vez. Si la instancia se apaga a medias, se libera sola en 30 segundos.
- Al cambiar de LLM o de modelo, las conversaciones abiertas empiezan de cero, porque cada proveedor las guarda en su formato.

Para usar otra base de datos, crea una clase que cumpla la interfaz `Almacen`, de `server/src/sessions.ts`.

## Límites y consumo

- **Conversación:** al pasar de `MAX_HISTORIAL` caracteres se olvidan las preguntas más antiguas, hasta quedarse en la mitad.
- **Resultado de una tool:** lo que pasa de `MAX_RESULTADO` caracteres se corta, y se avisa al LLM de que está incompleto.
- **Tokens:** al acabar cada pregunta, la terminal de `server/` muestra lo gastado:

```
[tokens] claude · claude-opus-5-5 | llamadas: 2 | entrada: 3120 (caché: 2048) | salida: 310
```

La entrada incluye la caché. `sin datos de 1` indica una llamada detenida, fallida o de un proveedor que no informa: ha podido gastar tokens que no están en la suma.

## Dónde está cada cosa

### `server/src`

| Archivo | Qué hace |
|---|---|
| `index.ts` | Arranque |
| `config.ts` | Variables de entorno, salvo las de los LLM |
| `app.ts` | API HTTP y errores para el usuario |
| `chat-loop.ts` | El recorrido de arriba y las instrucciones del asistente |
| `tool-policy.ts` | Qué tools puede usar el chat |
| `mcp-client.ts` | Conexión con `mcp-server` |
| `sessions.ts` | Conversaciones en memoria y su límite |
| `sessions-redis.ts` | Conversaciones en Redis, para varias instancias |
| `llm/` | Un adaptador por formato de API. Ver [llm.md](llm.md) |

### `mcp-server/src`

| Archivo | Qué hace |
|---|---|
| `tools/` | Las tools, una por archivo |
| `tool.ts` | `definirTool`: validación, formato MCP, errores y log |
| `http.ts` | `obtenerJson`: llamadas a APIs con límite de tiempo |
| `config.ts` | Variables de entorno, validadas al arrancar |
| `app.ts` | Servidor HTTP y token |
| `index.ts` | Arranque |

### `web/src`

| Archivo | Qué hace |
|---|---|
| `App.tsx` | La pantalla |
| `MensajeChat.tsx` | Un mensaje: texto, tools usadas y avisos |
| `useChat.ts` | Estado de la conversación |
| `api.ts` | Llamada a `server` y lectura de la respuesta |

## API de `server`

### `POST /api/chat`

```json
{ "message": "¿Qué festivos hay?", "conversationId": "opcional" }
```

Sin `conversationId` empieza una conversación nueva. La respuesta llega poco a poco (Server-Sent Events), con un JSON por evento:

| `type` | Campos | Cuándo |
|---|---|---|
| `conversation` | `id` | Siempre el primero. Es el `conversationId` para seguir la conversación |
| `text` | `text` | Un trozo de la respuesta |
| `tool_start` | `id`, `name`, `input` | Empieza a ejecutarse una tool |
| `tool_end` | `id`, `name`, `ok` | Termina |
| `done` | | Respuesta completa |
| `error` | `message` | Algo ha fallado. Sustituye a `done` |

```bash
curl -N http://127.0.0.1:3070/api/chat -H 'content-type: application/json' \
  -d '{"message":"¿Qué festivos hay?"}'
```

Errores antes de empezar, con el formato `{"error":"..."}`: `400` si falta el mensaje o el JSON está mal, `413` si es demasiado largo, `404` si la conversación no existe, `409` si ya tiene una respuesta en curso y `503` si no se puede acceder a Redis. Las conversaciones pueden borrarse tras 2 horas sin uso.

Si el cliente cierra la conexión, se cancelan la llamada al LLM y las tools en curso.

### `GET /health`

Devuelve `{"status":"ok"}`. Solo indica que `server` está en marcha, no que el LLM o `mcp-server` respondan. `mcp-server` tiene otro igual.

## Decisiones de diseño

- **Solo tools de lectura.** El LLM puede equivocarse o dejarse llevar por un texto malicioso que venga en los datos. Mientras no haya confirmación, `server` bloquea las que tienen `soloLectura: false`, y lo comprueba también al ejecutarlas. Se fía de lo que declara `mcp-server`, así que no lo conectes a servidores de terceros.
- **Las claves se quedan en `server`.** El navegador nunca las recibe.
- **`mcp-server` no guarda sesiones.** Cada petición es independiente, así que se puede reiniciar sin que el chat lo note.
- **`mcp-server` no arranca abierto a la red sin `MCP_TOKEN`.**
- **El resto del código no sabe qué LLM hay detrás.** Todos cumplen la interfaz `Llm`, de `server/src/llm/tipos.ts`.
