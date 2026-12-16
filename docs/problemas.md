# Problemas frecuentes

El chat enseña un mensaje corto. El detalle está en la terminal de `server/`.

| Qué ves | Causa | Solución |
|---|---|---|
| "No se puede conectar con el MCP server" y `ECONNREFUSED 127.0.0.1:3080` | `mcp-server` no está en marcha | `npm run dev` en `mcp-server/`, en otra terminal. No hace falta reiniciar el chat |
| El mismo mensaje y `Token no válido` en la terminal | `MCP_TOKEN` es distinto en los dos `.env` | Pon el mismo valor y reinicia los dos |
| La página http://127.0.0.1:3070 no abre | `server` no está en marcha | `npm run demo` en `server/` |
| La página dice `Cannot GET /` | Falta compilar la pantalla | `npm run build` en `web/` |
| `EADDRINUSE` al arrancar | El puerto ya está en uso, casi siempre por otra terminal con lo mismo | Ciérrala, o cambia `PORT` en el `.env` |
| "Falta ... en el .env" | Al proveedor elegido le falta una variable | Rellénala. Ver [llm.md](llm.md) |
| "Faltan las credenciales de Claude" | `LLM_PROVIDER=claude`, o no hay `.env`, y no hay clave | Pon la clave, o usa `npm run demo` |
| "ollama no encuentra el modelo" | El modelo no está descargado | `ollama pull qwen3:4b` |
| "No se puede conectar con ollama" | Ollama no está en marcha, o no es accesible desde WSL | Ábrelo y comprueba `curl http://127.0.0.1:11434/api/version` |
| Mi tool no aparece en el chat | No está en la lista, o tiene `soloLectura: false` | Añádela en `mcp-server/src/tools/index.ts`. Compruébalo con `npm run mcp:check` en `server/` |
| El LLM no usa mi tool, o usa otra | La `descripcion` no deja claro cuándo usarla | Reescríbela con las palabras que usaría quien pregunta |
| El LLM ha olvidado el principio de la conversación | Se ha pasado de `MAX_HISTORIAL`; sale en la terminal | Súbelo en `server/.env` si tu modelo admite más contexto |
| El LLM dice que los datos están incompletos | El resultado de la tool pasa de `MAX_RESULTADO` | Haz que la tool devuelva menos datos o acepte filtros. Si no, súbelo |
| "La conversación no existe o ha caducado" | Se ha reiniciado `server`, han pasado 2 horas, o hay varias instancias sin `REDIS_URL` | Pulsa "Nueva conversación". Con varias instancias, define `REDIS_URL` |
| "No se puede acceder a las conversaciones" | Redis no responde | Mira las líneas `[redis]` de la terminal y revisa `REDIS_URL` |
| He cambiado el `.env` y no se nota | Solo se lee al arrancar, y las variables de la terminal tienen prioridad | Reinicia. Comprueba que no la tengas definida con `echo $VARIABLE` |
| He cambiado `web/` y no se nota | El chat sirve la versión compilada | `npm run build` en `web/` y recarga la página |

## Con Docker

| Qué ves | Causa | Solución |
|---|---|---|
| `docker: unknown command: docker compose`, o `The command 'docker-compose' could not be found in this WSL 2 distro` | Falta Compose en WSL | Abre Docker Desktop y activa tu distro en Settings → Resources → WSL integration. Sin Docker Desktop, en Ubuntu: `sudo apt install docker-compose-v2` |
| `port is already allocated` o `address already in use` | El 3070 está en uso, quizá por `npm run demo` | Párala, o usa `CHAT_PORT=3071 docker compose up` |
| He cambiado el código y no se nota | La imagen es la anterior | `docker compose up --build`, o usa `docker compose watch` |
| "No se puede conectar con ollama" | Falta el contenedor de Ollama | Añade `--profile ollama`, o define `OLLAMA_URL`. Ver [Docker](../README.md#9-docker) |
| Un contenedor no llega a `healthy` | No ha podido arrancar, casi siempre por el `.env` | `docker compose logs chat` o `docker compose logs mcp-server` |

## Averiguar qué pieza falla

En este orden:

```bash
curl http://127.0.0.1:3080/health     # ¿está en marcha mcp-server?
npm run probar -- saludar '{"nombre":"Ana"}'     # en mcp-server/: ¿funciona la tool?
npm run mcp:check                     # en server/: ¿la ve el chat?
npm run demo                          # en server/: ¿funciona el chat sin LLM?
```

Si todo eso va bien, el problema está en el LLM o en su configuración.
