import { useEffect, useRef, useState } from "react";
import { LoaderCircle, RefreshCw } from "lucide-react";
import type { Language } from "../../../shared/types";
import { languageName } from "../../ui";

export function CvPreview({
  id,
  language,
}: {
  id: string;
  language: Language;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<"loading" | "ready" | "error">(
    "loading",
  );

  useEffect(() => {
    const host = frame.current;
    if (!host) return;
    let active = true;
    let destroy: (() => void) | undefined;
    async function render(target: HTMLDivElement) {
      const [pdfjs, worker, data] = await Promise.all([
        import("pdfjs-dist"),
        import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
        window.falcon.profileCvPdf(id, language),
      ]);
      if (!active) return;
      pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
      const loading = pdfjs.getDocument({
        data,
        isEvalSupported: false,
        useSystemFonts: true,
      });
      destroy = () => void loading.destroy().catch(() => undefined);
      const pdf = await loading.promise;
      for (let index = 1; index <= pdf.numPages && active; index++) {
        const page = await pdf.getPage(index);
        if (!active) return;
        const size = page.getViewport({ scale: 1 });
        const rasterWidth = Math.min(
          2560,
          Math.max(1000, target.clientWidth * devicePixelRatio),
        );
        const viewport = page.getViewport({ scale: rasterWidth / size.width });
        const canvas = document.createElement("canvas");
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        canvas.setAttribute("role", "img");
        canvas.setAttribute("aria-label", `Page ${index} of ${pdf.numPages}`);
        await page.render({ canvas, viewport }).promise;
        if (active) target.append(canvas);
      }
      if (active) setStatus("ready");
    }
    void render(host).catch(() => {
      if (!active) return;
      host.replaceChildren();
      setStatus("error");
    });
    return () => {
      active = false;
      destroy?.();
      host.replaceChildren();
    };
  }, [attempt, id, language]);

  return (
    <div
      className="profile-cv-frame db-scroll"
      tabIndex={0}
      role="region"
      aria-label={`${languageName[language]} CV preview`}
    >
      {status === "loading" && (
        <p className="sp-legend profile-cv-status" role="status">
          <LoaderCircle size={16} className="sp-spin" aria-hidden="true" />
          Loading your CV…
        </p>
      )}
      {status === "error" && (
        <div className="profile-cv-status">
          <p role="alert">Falcon could not load this PDF.</p>
          <button
            type="button"
            className="db-button db-button-small"
            onClick={() => {
              setStatus("loading");
              setAttempt((value) => value + 1);
            }}
          >
            <RefreshCw size={13} aria-hidden="true" /> Try again
          </button>
        </div>
      )}
      <div ref={frame} className="profile-cv-pages" />
    </div>
  );
}
