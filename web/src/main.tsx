import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ConfigProvider } from "antd";
import esES from "antd/locale/es_ES";
import { App } from "./App";
import "./styles.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ConfigProvider
      locale={esES}
      theme={{ token: { colorPrimary: "#1C4CDE", colorError: "#D00A1D", fontFamily: "Noway, Arial, sans-serif" } }}
    >
      <App />
    </ConfigProvider>
  </StrictMode>,
);
