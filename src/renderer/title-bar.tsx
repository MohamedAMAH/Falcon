import { useEffect, useState } from "react";
import { Copy, Minus, Square, X } from "lucide-react";
import logo from "../../assets/falcon.svg";
import "./title-bar.css";

/* Falcon's own window title strip with its own minimize, maximize and close
   buttons. The rest of the strip drags the window; double-click maximizes. */
export function TitleBar() {
  // Outside the desktop app (tests, previews) there is no window to control.
  const desktop = typeof window.falcon !== "undefined";
  const [maximized, setMaximized] = useState(false);
  useEffect(() => {
    if (!desktop) return;
    void window.falcon.windowControl("state").then(setMaximized);
    return window.falcon.onWindowState(setMaximized);
  }, [desktop]);
  const act = (action: "minimize" | "maximize" | "close") =>
    void window.falcon.windowControl(action).then(setMaximized);
  return (
    <div className="title-bar">
      <span className="title-bar-name" aria-hidden="true">
        <img src={logo} alt="" />
        Falcon
      </span>
      {desktop && (
        <div className="title-bar-controls">
          <button
            type="button"
            aria-label="Minimize"
            title="Minimize"
            onClick={() => act("minimize")}
          >
            <Minus size={15} strokeWidth={1.8} />
          </button>
          <button
            type="button"
            aria-label={maximized ? "Restore" : "Maximize"}
            title={maximized ? "Restore" : "Maximize"}
            onClick={() => act("maximize")}
          >
            {maximized ? (
              <Copy size={13} strokeWidth={1.8} />
            ) : (
              <Square size={12} strokeWidth={1.9} />
            )}
          </button>
          <button
            type="button"
            className="is-close"
            aria-label="Close"
            title="Close"
            onClick={() => act("close")}
          >
            <X size={16} strokeWidth={1.8} />
          </button>
        </div>
      )}
    </div>
  );
}
