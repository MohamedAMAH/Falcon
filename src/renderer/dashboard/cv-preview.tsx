import { useLayoutEffect, useRef } from "react";
import { contactLine, entryTextRuns, fullName } from "../../shared/resume";
import type { Entry, Resume } from "../../shared/types";
import { languageName } from "../ui";
import { cx } from "./state";

function EmphasizedText({
  entry,
  index,
  text,
}: {
  entry: Entry;
  index: number;
  text: string;
}) {
  const spans = (entry.emphasis ?? [])
    .filter((span) => span.line === index && span.text)
    .map((span) => ({ ...span, start: text.indexOf(span.text) }))
    .filter(({ start }) => start >= 0)
    .sort((a, b) => a.start - b.start);
  if (!spans.length) return text;

  let end = 0;
  const fragments = spans.flatMap((span) => {
    if (span.start < end) return [];
    const leading = text.slice(end, span.start);
    end = span.start + span.text.length;
    return [
      leading,
      <span
        key={span.start}
        className={cx(span.bold && "is-bold", span.italic && "is-italic")}
      >
        {span.text}
      </span>,
    ];
  });
  return (
    <>
      {fragments}
      {text.slice(end)}
    </>
  );
}

function EntryHeading({
  text,
  right,
  emphasis,
}: {
  text: string;
  right?: string;
  emphasis: NonNullable<Entry["titleEmphasis"]>;
}) {
  if (!text && !right) return null;
  return (
    <div className="pv-cv-line">
      <span
        className={cx(
          emphasis.includes("bold") && "is-bold",
          emphasis.includes("italic") && "is-italic",
        )}
      >
        {text}
      </span>
      {right && <span>{right}</span>}
    </div>
  );
}

function EntryPreview({ entry }: { entry: Entry }) {
  return (
    <div className="pv-cv-entry">
      <EntryHeading
        text={entry.title}
        right={entry.rightTitle}
        emphasis={entry.titleEmphasis ?? "bold"}
      />
      <EntryHeading
        text={entry.subtitle}
        right={entry.rightSubtitle}
        emphasis={entry.subtitleEmphasis ?? "plain"}
      />
      {entryTextRuns(entry).map(({ paragraph, lines }) => {
        const Group = paragraph
          ? "div"
          : entry.listStyle === "numbered"
            ? "ol"
            : "ul";
        const Line = paragraph ? "p" : "li";
        return (
          <Group key={lines[0].index}>
            {lines.map(({ index, text }) => (
              <Line key={index}>
                <EmphasizedText entry={entry} index={index} text={text} />
              </Line>
            ))}
          </Group>
        );
      })}
      {entry.links.length > 0 && (
        <p>{entry.links.map((link) => link.label || link.url).join(" · ")}</p>
      )}
    </div>
  );
}

export function CvPreview({ resume }: { resume: Resume }) {
  const frame = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLElement>(null);
  const size = resume.layout.pageSizePt;
  const ratio =
    size &&
    Number.isFinite(size.height / size.width) &&
    size.width > 0 &&
    size.height > 0
      ? size.height / size.width
      : 297 / 210;

  useLayoutEffect(() => {
    const viewport = frame.current;
    const paper = sheet.current;
    const article = content.current;
    if (!viewport || !paper || !article) return;
    const fit = () => {
      const width = article.offsetWidth;
      const height = width * ratio;
      const scale = Math.max(
        0,
        Math.min(
          viewport.clientWidth / width,
          viewport.clientHeight / height,
          1,
        ),
      );
      paper.style.width = `${width * scale}px`;
      paper.style.height = `${height * scale}px`;
      article.style.setProperty(
        "--cv-scale",
        String(scale * Math.min(1, height / article.offsetHeight)),
      );
    };
    const resize = new ResizeObserver(fit);
    resize.observe(viewport);
    resize.observe(article);
    fit();
    return () => resize.disconnect();
  }, [ratio]);

  return (
    <div className="profile-cv-frame" ref={frame}>
      <div className="profile-cv-sheet" ref={sheet}>
        <article
          className="pv-paper profile-cv-content"
          ref={content}
          lang={resume.language}
          aria-label={`${languageName[resume.language]} CV preview`}
        >
          <header>
            <h2>{fullName(resume) || `${languageName[resume.language]} CV`}</h2>
            {resume.headline && <p>{resume.headline}</p>}
            <small>
              {[
                contactLine(resume),
                ...resume.links.map((link) => link.label || link.url),
              ]
                .filter(Boolean)
                .join(" · ")}
            </small>
          </header>
          {resume.sections.map((section, index) => (
            <section key={index} className="profile-cv-section">
              {section.heading && (
                <h3
                  className={cx(
                    "profile-cv-heading",
                    `is-${section.divider ?? "solid"}`,
                  )}
                >
                  {section.heading}
                </h3>
              )}
              {section.entries.map((entry) => (
                <EntryPreview key={entry.id} entry={entry} />
              ))}
            </section>
          ))}
        </article>
      </div>
    </div>
  );
}
