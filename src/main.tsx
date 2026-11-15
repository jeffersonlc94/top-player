import React from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app/App";
import { startDiagnosticSession } from "./performance/sessionLog";
import "./styles/main.css";
startDiagnosticSession();
createRoot(document.getElementById("root")!).render(<App />);
