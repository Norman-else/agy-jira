import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";
import { JiraApp } from "./App";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <JiraApp />
  </StrictMode>,
);
