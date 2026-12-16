import type { Tool } from "@modelcontextprotocol/sdk/types.js";

/** Una tool que el LLM pide ejecutar. */
export interface Peticion {
  id: string;
  nombre: string;
  argumentos: Record<string, unknown>;
}

export interface Resultado {
  id: string;
  texto: string;
  esError: boolean;
}

/** Tokens de una llamada. La entrada incluye los que el proveedor ha leído de su caché. */
export interface Uso {
  entrada: number;
  cache: number;
  salida: number;
}

/** Mensaje en el formato propio de cada proveedor: el resto del código no lo mira por dentro. */
export type Mensaje = unknown;

export interface OpcionesTurno {
  system: string;
  tools: Tool[];
  mensajes: readonly Mensaje[];
  alTexto: (texto: string) => void;
  /** Se llama aunque la respuesta acabe en error, porque esos tokens también se pagan. */
  alUso?: (uso: Uso) => void;
  signal?: AbortSignal;
}

/** Lo que el chat necesita de un LLM. Para añadir un proveedor nuevo, basta con implementar esto. */
export interface Llm {
  /** Proveedor y modelo, para el log de arranque. */
  readonly nombre: string;
  mensajeUsuario(contexto: string, pregunta: string): Mensaje;
  /** Una respuesta de solo texto, para cerrar las que el usuario detiene. */
  mensajeAsistente(texto: string): Mensaje;
  mensajesResultados(resultados: Resultado[]): Mensaje[];
  /** Una llamada al modelo. Sin peticiones, la respuesta es la definitiva. */
  turno(opciones: OpcionesTurno): Promise<{ mensaje: Mensaje; peticiones: Peticion[] }>;
  /** Traduce un error del proveedor a algo útil para el usuario. */
  explicarError(error: unknown): string | undefined;
}

/** Error cuyo mensaje se puede enseñar tal cual al usuario. */
export class ErrorChat extends Error {}
