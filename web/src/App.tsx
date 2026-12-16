import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { PlusOutlined, SendOutlined, StopOutlined } from "@ant-design/icons";
import { Button, Input } from "antd";
import logo from "./assets/logo.png";
import { MensajeChat } from "./MensajeChat";
import { useChat } from "./useChat";

/** Cámbialas por preguntas que respondan tus tools. */
const SUGERENCIAS = [
  "¿Qué puedes hacer?",
  "¿Qué festivos hay este año?",
];

export function App() {
  const { mensajes, respondiendo, enviar, detener, reiniciar } = useChat();
  const [borrador, setBorrador] = useState("");
  const lista = useRef<HTMLElement>(null);
  const seguirAbajo = useRef(true);

  // Acompaña al texto nuevo, salvo que el usuario haya subido a leer
  useEffect(() => {
    if (seguirAbajo.current) lista.current?.scrollTo({ top: lista.current.scrollHeight });
  }, [mensajes]);

  function alDesplazar(): void {
    const el = lista.current!;
    seguirAbajo.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
  }

  function mandar(texto: string): void {
    if (!texto.trim() || respondiendo) return;
    seguirAbajo.current = true;
    setBorrador("");
    void enviar(texto.trim());
  }

  function alPulsar(e: KeyboardEvent): void {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      mandar(borrador);
    }
  }

  return (
    <div className="app">
      <header className="cabecera">
        <img src={logo} alt="Logo" />
        <h1>Asistente</h1>
        {mensajes.length > 0 && (
          <Button ghost icon={<PlusOutlined />} onClick={reiniciar}>
            Nueva conversación
          </Button>
        )}
      </header>

      <main className="lista" ref={lista} onScroll={alDesplazar}>
        <div className="columna">
          {mensajes.length === 0 ? (
            <section className="inicio">
              <h2>¿Qué quieres consultar?</h2>
              <p>Respondo con los datos de las tools de tu MCP server.</p>
              <div className="sugerencias">
                {SUGERENCIAS.map((s) => (
                  <Button key={s} size="large" onClick={() => mandar(s)}>
                    {s}
                  </Button>
                ))}
              </div>
            </section>
          ) : (
            mensajes.map((m, i) => (
              <MensajeChat key={m.id} mensaje={m} escribiendo={respondiendo && i === mensajes.length - 1} />
            ))
          )}
        </div>
      </main>

      <footer className="entrada">
        <div className="columna entrada-fila">
          <Input.TextArea
            autoFocus
            aria-label="Tu pregunta"
            placeholder="Escribe tu pregunta"
            autoSize={{ minRows: 1, maxRows: 6 }}
            size="large"
            value={borrador}
            onChange={(e) => setBorrador(e.target.value)}
            onKeyDown={alPulsar}
          />
          {respondiendo ? (
            <Button size="large" icon={<StopOutlined />} onClick={detener}>
              Detener
            </Button>
          ) : (
            <Button
              size="large"
              type="primary"
              icon={<SendOutlined />}
              disabled={!borrador.trim()}
              onClick={() => mandar(borrador)}
            >
              Enviar
            </Button>
          )}
        </div>
      </footer>
    </div>
  );
}
