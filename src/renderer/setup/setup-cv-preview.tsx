import { useEffect, useRef, useState } from "react";
import { ExternalLink, LoaderCircle, RefreshCw } from "lucide-react";
import type { CvLayout, Language } from "../../shared/types";
import { languageName } from "../ui";

function CvSetupPdf({
  id,
  language,
  pages,
  onReady,
  onOpen,
}: {
  id: string;
  language: Language;
  pages: number;
  onReady: (language: Language) => void;
  onOpen: (language: Language) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const readyCallback = useRef(onReady);
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<"loading" | "ready" | "error">(
    "loading",
  );

  useEffect(() => {
    readyCallback.current = onReady;
  }, [onReady]);

  useEffect(() => {
    let active = true;
    let destroy: (() => void) | undefined;
    const target = host.current;
    async function render() {
      const [pdfjs, worker, data] = await Promise.all([
        import("pdfjs-dist"),
        import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
        window.falcon.setupCvPdf(id, language),
      ]);
      if (!active || !target) return;
      pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
      const loading = pdfjs.getDocument({
        data,
        isEvalSupported: false,
        useSystemFonts: true,
      });
      destroy = () => {
        void loading.destroy().catch(() => undefined);
      };
      const pdf = await loading.promise;
      for (let index = 1; index <= pdf.numPages; index++) {
        const page = await pdf.getPage(index);
        if (!active) return;
        const viewport = page.getViewport({ scale: 1.5 });
        const canvas = document.createElement("canvas");
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        canvas.setAttribute("role", "img");
        canvas.setAttribute("aria-label", `Page ${index} of ${pdf.numPages}`);
        await page.render({ canvas, viewport }).promise;
        if (active) target.append(canvas);
      }
      if (active) {
        setStatus("ready");
        readyCallback.current(language);
      }
    }
    void render().catch(() => {
      if (active) {
        target?.replaceChildren();
        setStatus("error");
      }
    });
    return () => {
      active = false;
      destroy?.();
      target?.replaceChildren();
    };
  }, [attempt, id, language]);

  return (
    <figure className="sp-cv-pdf">
      <figcaption>
        <span>
          <strong>{languageName[language]} CV</strong>
          {pages > 1 && <small>{pages} pages</small>}
        </span>
        <button
          type="button"
          className="sp-ghost sp-compact-action"
          aria-label={`Open the ${languageName[language]} CV as a PDF`}
          onClick={() => onOpen(language)}
        >
          <ExternalLink size={13} aria-hidden="true" /> Open
        </button>
      </figcaption>
      {status === "loading" && (
        <p role="status">
          <LoaderCircle className="sp-spin" size={16} aria-hidden="true" />{" "}
          Loading PDF…
        </p>
      )}
      {status === "error" && (
        <div>
          <p role="alert">This PDF preview could not load.</p>
          <button
            type="button"
            className="sp-quiet"
            onClick={() => {
              setStatus("loading");
              setAttempt(attempt + 1);
            }}
          >
            <RefreshCw size={14} aria-hidden="true" /> Try again
          </button>
        </div>
      )}
      <div
        ref={host}
        className="sp-cv-pdf-pages"
        role="region"
        aria-label={`${languageName[language]} CV pages`}
        tabIndex={status === "ready" && pages > 1 ? 0 : undefined}
      />
    </figure>
  );
}

export function CvSetupPreviews({
  layout,
  onReady,
  onOpen,
}: {
  layout: CvLayout;
  onReady: (language: Language) => void;
  onOpen: (language: Language) => void;
}) {
  return (
    <div className="sp-cv-pdfs">
      {(["en", "de"] as const).map((language) => (
        <CvSetupPdf
          key={language}
          id={layout.id}
          language={language}
          pages={layout.pages[language]}
          onReady={onReady}
          onOpen={onOpen}
        />
      ))}
    </div>
  );
}
