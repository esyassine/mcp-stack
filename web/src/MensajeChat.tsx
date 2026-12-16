import { CheckCircleOutlined, CloseCircleOutlined, LoadingOutlined } from "@ant-design/icons";
import { Alert } from "antd";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { Mensaje, Parte } from "./useChat";

const ICONOS = {
  en_curso: <LoadingOutlined />,
  ok: <CheckCircleOutlined />,
  error: <CloseCircleOutlined />,
};

const ESTADOS = { en_curso: "Consultando", ok: "Consultado", error: "No se pudo consultar" };

export function MensajeChat({ mensaje, escribiendo }: { mensaje: Mensaje; escribiendo: boolean }) {
  if (mensaje.rol === "usuario") {
    return <div className="mensaje usuario">{mensaje.partes.map((p) => p.tipo === "texto" && p.texto)}</div>;
  }
  const ultima = mensaje.partes.at(-1);
  const pensando = escribiendo && (!ultima || (ultima.tipo === "tool" && ultima.estado !== "en_curso"));
  return (
    <div className="mensaje asistente" aria-busy={escribiendo}>
      {mensaje.partes.map((p, i) => (
        <ParteMensaje key={i} parte={p} />
      ))}
      {pensando && (
        <div className="tool" role="status">
          <LoadingOutlined /> Pensando
        </div>
      )}
      {mensaje.aviso && <Alert type={mensaje.aviso.tipo} showIcon message={mensaje.aviso.texto} />}
    </div>
  );
}

/** consultar_festivos → consultar festivos */
function nombreLegible(tool: string): string {
  return tool.replaceAll("_", " ");
}

function ParteMensaje({ parte }: { parte: Parte }) {
  if (parte.tipo === "tool") {
    return (
      <div className={`tool ${parte.estado}`} role="status">
        {ICONOS[parte.estado]} {ESTADOS[parte.estado]}: {nombreLegible(parte.nombre)}
      </div>
    );
  }
  return (
    <div className="markdown">
      <Markdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ href, children }) => (
            <a href={href} target="_blank" rel="noreferrer">
              {children}
            </a>
          ),
          table: ({ children }) => (
            <div className="tabla">
              <table>{children}</table>
            </div>
          ),
        }}
      >
        {parte.texto}
      </Markdown>
    </div>
  );
}
