import { createRoot } from "react-dom/client";
import "@fontsource-variable/geist";
import "./setup.css";
import "../setup-connections.css";
import { SetupPreview } from "./SetupPreview";
import { PreviewProvider } from "./PreviewStates";

createRoot(document.getElementById("root")!).render(
  <PreviewProvider>
    <SetupPreview />
  </PreviewProvider>,
);
