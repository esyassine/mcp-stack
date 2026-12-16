# Elegir el LLM

En `server/`:

```bash
cp .env.example .env     # solo la primera vez
```

1. En `.env`, pon el proveedor en `LLM_PROVIDER`.
2. Rellena su bloque, en ese mismo archivo.
3. Arranca con `npm run dev`. La primera línea dice qué LLM está en uso.

Los cambios en `.env` necesitan reiniciar. Para probar un proveedor sin editar el archivo: `LLM_PROVIDER=ollama npm run dev`. Sin `.env` ni `LLM_PROVIDER`, se usa `claude`.

| `LLM_PROVIDER` | Qué es | Qué rellenar |
|---|---|---|
| `demo` | Sin IA: busca el nombre de una tool en el mensaje | Nada |
| `ollama` | Modelo en tu equipo, sin clave | Nada. Antes, descarga el modelo |
| `claude` | API de Anthropic | `ANTHROPIC_API_KEY`, o inicia sesión con `ant auth login` |
| `openai` | GPT | `OPENAI_API_KEY` |
| `azure` | GPT en Azure | `AZURE_OPENAI_ENDPOINT`, `AZURE_OPENAI_API_KEY` y `AZURE_OPENAI_DEPLOYMENT` |
| `gemini` | Google | `GEMINI_API_KEY` |
| `mistral` | Mistral | `MISTRAL_API_KEY` |
| `bedrock` | Claude en AWS | `AWS_REGION` y tus credenciales de AWS |
| `vertex` | Claude en Google Cloud | `VERTEX_PROJECT_ID` y `gcloud auth application-default login` |
| `foundry` | Claude en Microsoft Foundry | `FOUNDRY_RESOURCE` y `FOUNDRY_API_KEY` |
| `compatible` | Otra API con formato OpenAI: vLLM, LM Studio... | `COMPATIBLE_URL` y `COMPATIBLE_MODEL` |

En `.env.example` está dónde conseguir cada clave y qué otros modelos hay. El `.env` no se sube a git: no pongas claves en `.env.example`.

## A dónde van los datos

Las preguntas y todo lo que devuelven las tools se envían al LLM elegido. Solo se quedan en tu equipo con `demo`, o con `ollama` y un modelo local. Antes de usar otro con datos internos, confirma que la empresa lo permite.

## Ollama

```bash
ollama pull qwen3:4b
LLM_PROVIDER=ollama npm run dev     # en server/
```

- Si Ollama está instalado en Windows, ejecuta `ollama pull` en Windows.
- El modelo tiene que admitir tools: https://ollama.com/search?c=tools
- Los modelos pequeños eligen peor la tool y pueden inventarse datos. Sin GPU, además, son lentos.
- Con menos de 24 GB de memoria gráfica, Ollama usa por defecto 4.000 tokens de contexto. Si corta respuestas u olvida cosas, sube `OLLAMA_CONTEXT_LENGTH` en la configuración de Ollama, o baja `MAX_HISTORIAL` y `MAX_RESULTADO` en `.env`.

## GPT (OpenAI y Azure)

Desde GPT-5.4, la API que usamos solo admite tools con `reasoning_effort=none`, que es el valor por defecto aquí. Con modelos antiguos como `gpt-4.1`, deja vacía la variable `OPENAI_REASONING_EFFORT` (o `AZURE_OPENAI_REASONING_EFFORT`).

## Claude

La API se paga aparte de una suscripción a claude.ai, aunque los planes Max, Ultra y Team incluyen créditos que hay que activar.

Con `LLM_PROVIDER=claude` y la mayoría de modelos, si un filtro de seguridad rechaza una pregunta, la API la reintenta con otro modelo de Claude. Se controla con `CON_FALLBACK`, en `server/src/llm/claude.ts`.

## Añadir un proveedor

Si su API tiene formato OpenAI, usa `compatible`: no hace falta código. Para darle nombre propio, añade una entrada en `PROVEEDORES`, en `server/src/llm/index.ts`:

```ts
groq: (env) =>
  new LlmOpenAI({
    proveedor: "groq",
    baseURL: "https://api.groq.com/openai/v1",
    apiKey: exigir(env, "GROQ_API_KEY"),
    modelo: exigir(env, "GROQ_MODEL"),
  }),
```

Y sus variables en `.env.example`. Si la API tiene otro formato, crea una clase que cumpla la interfaz `Llm` (`server/src/llm/tipos.ts`). `demo.ts` es el ejemplo más corto.
