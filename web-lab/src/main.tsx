import "@fontsource-variable/outfit";
import "@fontsource-variable/fraunces/full.css";
import "@fontsource-variable/jetbrains-mono";
import "@fontsource-variable/noto-sans-sc";
import "@fontsource-variable/noto-serif-sc";
import "@fontsource/instrument-serif/400-italic.css";
import "lxgw-wenkai-screen-webfont/lxgwwenkaiscreen.css";
import { MotionConfig } from "motion/react";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { App } from "./App";
import { ToastHost } from "./components/ui";
import { WorkbenchProvider } from "./lib/workbench";
import "./index.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <MotionConfig reducedMotion="user">
      <BrowserRouter>
        <WorkbenchProvider>
          <ToastHost>
            <App />
          </ToastHost>
        </WorkbenchProvider>
      </BrowserRouter>
    </MotionConfig>
  </StrictMode>,
);
