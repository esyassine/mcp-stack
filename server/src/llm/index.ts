import Anthropic from "@anthropic-ai/sdk";
import { LlmClaude } from "./claude.js";
import { LlmDemo } from "./demo.js";
import { LlmOpenAI } from "./openai.js";
import type { Llm } from "./tipos.js";

type Env = Record<string, string | undefined>;

/** Cada proveedor lee su bloque de .env.example. Los SDK de las nubes solo se cargan si se usan. */
const PROVEEDORES: Record<string, (env: Env) => Llm | Promise<Llm>> = {
  demo: () => new LlmDemo(),

  // Sin clave también vale: el SDK usa la sesión de `ant auth login` si existe
  claude: (env) => new LlmClaude("claude", new Anthropic(), env.CLAUDE_MODEL || "claude-opus-5-5"),

  bedrock: async (env) => {
    const { AnthropicBedrockMantle } = await import("@anthropic-ai/bedrock-sdk");
    const cliente = new AnthropicBedrockMantle({ awsRegion: exigir(env, "AWS_REGION") });
    return new LlmClaude("bedrock", cliente, env.BEDROCK_MODEL || "anthropic.claude-opus-5-5");
  },

  vertex: async (env) => {
    const { AnthropicVertex } = await import("@anthropic-ai/vertex-sdk");
    const cliente = new AnthropicVertex({
      projectId: exigir(env, "VERTEX_PROJECT_ID"),
      region: env.VERTEX_REGION || "global",
    });
    return new LlmClaude("vertex", cliente, env.VERTEX_MODEL || "claude-opus-5-5");
  },

  foundry: async (env) => {
    const { AnthropicFoundry } = await import("@anthropic-ai/foundry-sdk");
    const cliente = new AnthropicFoundry({
      resource: exigir(env, "FOUNDRY_RESOURCE"),
      apiKey: exigir(env, "FOUNDRY_API_KEY"),
    });
    return new LlmClaude("foundry", cliente, env.FOUNDRY_DEPLOYMENT || "claude-opus-5-5");
  },

  ollama: (env) =>
    new LlmOpenAI({
      proveedor: "ollama",
      baseURL: env.OLLAMA_URL || "http://127.0.0.1:11434/v1",
      apiKey: env.OLLAMA_API_KEY || "ollama", // en local no la comprueba, pero el SDK la pide
      modelo: env.OLLAMA_MODEL || "qwen3:4b",
    }),

  openai: (env) =>
    new LlmOpenAI({
      proveedor: "openai",
      baseURL: "https://api.openai.com/v1",
      apiKey: exigir(env, "OPENAI_API_KEY"),
      modelo: env.OPENAI_MODEL || "gpt-6-luna",
      reasoningEffort: env.OPENAI_REASONING_EFFORT ?? "none",
    }),

  azure: (env) =>
    new LlmOpenAI({
      proveedor: "azure",
      baseURL: `${exigir(env, "AZURE_OPENAI_ENDPOINT").replace(/\/+$/, "")}/openai/v1/`,
      apiKey: exigir(env, "AZURE_OPENAI_API_KEY"),
      modelo: exigir(env, "AZURE_OPENAI_DEPLOYMENT"),
      reasoningEffort: env.AZURE_OPENAI_REASONING_EFFORT ?? "none",
    }),

  gemini: (env) =>
    new LlmOpenAI({
      proveedor: "gemini",
      baseURL: "https://generativelanguage.googleapis.com/v1beta/openai/",
      apiKey: exigir(env, "GEMINI_API_KEY"),
      modelo: env.GEMINI_MODEL || "gemini-4-hydrogen",
    }),

  mistral: (env) =>
    new LlmOpenAI({
      proveedor: "mistral",
      baseURL: "https://api.mistral.ai/v1",
      apiKey: exigir(env, "MISTRAL_API_KEY"),
      modelo: env.MISTRAL_MODEL || "mistral-medium-latest",
      pedirUso: false, // informa de los tokens sin pedirlo y puede rechazar stream_options
    }),

  compatible: (env) =>
    new LlmOpenAI({
      proveedor: "compatible",
      baseURL: exigir(env, "COMPATIBLE_URL"),
      apiKey: env.COMPATIBLE_API_KEY || "sin-clave",
      modelo: exigir(env, "COMPATIBLE_MODEL"),
      reasoningEffort: env.COMPATIBLE_REASONING_EFFORT,
    }),
};

export async function crearLlm(env: Env = process.env): Promise<Llm> {
  const proveedor = env.LLM_PROVIDER || "claude";
  const crear = Object.hasOwn(PROVEEDORES, proveedor) ? PROVEEDORES[proveedor] : undefined;
  if (!crear) {
    throw new Error(`LLM_PROVIDER="${proveedor}" no existe. Opciones: ${Object.keys(PROVEEDORES).join(", ")}.`);
  }
  return crear(env);
}

function exigir(env: Env, variable: string): string {
  const valor = env[variable];
  if (!valor) throw new Error(`Falta ${variable} en el .env para LLM_PROVIDER=${env.LLM_PROVIDER}.`);
  return valor;
}
