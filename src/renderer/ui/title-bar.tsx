import { useEffect, useState } from "react";
import logo from "../../../assets/falcon.svg";
import "./title-bar.css";

/* Falcon's own window title strip with the same minimize, maximize and close
   buttons as Chirp. The rest of the strip drags the window; double-click maximizes. */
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
    <div className="title-bar" data-maximized={maximized}>
      <span className="title-bar-name" aria-hidden="true">
        <img src={logo} alt="" />
        Falcon
      </span>
      {desktop && (
        <div className="title-bar-controls">
          <button
            type="button"
            aria-label="Minimize"
            onClick={() => act("minimize")}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M6 12h12" />
            </svg>
          </button>
          <button
            type="button"
            aria-label={maximized ? "Restore" : "Maximize"}
            onClick={() => act("maximize")}
          >
            <svg className="enlarge" viewBox="0 0 24 24" aria-hidden="true">
              <rect
                className="duo"
                x="5.5"
                y="5.5"
                width="13"
                height="13"
                rx="3.4"
              />
            </svg>
            <svg className="restore" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M9.5 9.5V8.6a3 3 0 0 1 3-3h2.9a3 3 0 0 1 3 3v2.9a3 3 0 0 1-3 3h-.9" />
              <rect
                className="duo"
                x="5.2"
                y="9.5"
                width="9.3"
                height="9.3"
                rx="2.8"
              />
            </svg>
          </button>
          <button
            type="button"
            className="close"
            aria-label="Close"
            onClick={() => act("close")}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="m6.8 6.8 10.4 10.4m0-10.4L6.8 17.2" />
            </svg>
          </button>
        </div>
      )}
    </div>
  );
}
