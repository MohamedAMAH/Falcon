import type { Job, Profile } from "../../../shared/types.js";
import { places } from "../settings/defaults.js";

const germany = /\b(?:Germany|Deutschland)\b/i;
const authorization =
  /work authori[sz]ation|authori[sz]ed to work|right to work|eligible to work|legally work|work eligibility|arbeitserlaubnis|arbeitsberechtigung|beschäftigungsberechtigung|berechtigt[\s\S]*zu arbeiten|dürfen sie[\s\S]*arbeiten/i;
const restrictedAuthorization =
  /sponsor|visa|visum|citizen|staatsangehör|unrestrict|without (?:work )?(?:restrictions|limitations)|any employer|uneingeschränkt|ohne einschränkungen|unbefristet|permanent|full.time|vollzeit|(?:permit|erlaubnis).*(?:type|number|expiry|gültig bis|nummer|datum)/i;
const enrollment =
  /\benroll(?:ed|ment|ing)|student status|currently (?:a student|studying)|immatrikul|eingeschrieben|studienstatus|studieren sie|derzeit (?:student|im studium)/i;
const enrollmentDetails =
  /semester|(?:university|hochschule) name|name der|proof|certificate|bescheinigung|nachweis|full.time|part.time|vollzeit|teilzeit|until|entire|duration|during|während|abschlussdatum|graduation/i;
const education =
  /\beducation\b|academic (?:history|background)|ausbildung|studium|bildungsweg|akademisch/i;
const studying =
  /\b(?:currently (?:enrolled|studying|pursuing)|enrolled since|in progress|ongoing|present|heute|laufend|seit\s+20\d{2}|(?:aktuell|derzeit) (?:immatrikuliert|eingeschrieben|im studium)|eingeschrieben seit)\b/i;
const finished =
  /\b(?:not (?:currently )?enrolled|no longer enrolled|withdrawn|exmatrikuliert|graduated|degree completed|studium abgeschlossen|abschluss erworben)\b/i;
const range =
  /\b(20\d{2})\s*(?:[-–—]|\bto\b|\bbis\b)\s*(?:(?:\d{1,2}[/.]|[\p{L}]{3,}\.?\s+))?(20\d{2})\b/iu;
const expected =
  /(?:expected(?: (?:graduation|completion))?|voraussichtlich(?:er abschluss)?)\s*[:(]?\s*(?:[\p{L}]{3,}\.?\s+|\d{1,2}[/.])?(20\d{2})/iu;
const weeklyHoursQuestion =
  /\bweekly (?:working )?hours\b|\bhours\b[^?\n]{0,42}\b(?:a|per) week\b|wochenstunden|stunden (?:pro|je) woche/i;
const hoursQualification =
  /(?:up to|at least|at most|minimum|maximum|between|mindestens|höchstens|bis zu|maximal|minimal)/i;

function weeklyHoursOffered(job: Job) {
  if (job.hours !== null && Number.isFinite(job.hours) && job.hours > 0)
    return String(job.hours);
  const text = job.description;
  const schedule =
    /\b(\d{1,2})\s*(?:hours?\s+(?:a|per)\s+week|wochenstunden|stunden\s*(?:(?:pro|je)\s+|\/\s*)woche|h\s*\/\s*(?:week|woche))\b/gi;
  const offered = new Set<string>();
  for (const match of text.matchAll(schedule)) {
    const before = text.slice(Math.max(0, match.index - 24), match.index);
    const after = text.slice(
      match.index + match[0].length,
      match.index + match[0].length + 12,
    );
    if (
      /\d\s*(?:[-–—.,]|(?:to|bis|or|oder))\s*$/i.test(before) ||
      hoursQualification.test(before + " " + after)
    )
      return "";
    offered.add(match[1]);
  }
  return offered.size === 1 ? [...offered][0] : "";
}

export function applicantFacts(profile: Profile, job: Job, date: string) {
  const approved = profile.approved[profile.originalLanguage]
    ? profile.masters[profile.originalLanguage]
    : Object.values(profile.masters).find(
        (resume) => profile.approved[resume.language],
      );
  const year = Number(date.slice(0, 4));
  const enrolled = approved?.sections.some(
    ({ heading, entries }) =>
      education.test(heading) &&
      entries.some((entry) => {
        const text = [
          entry.title,
          entry.subtitle,
          entry.rightTitle,
          entry.rightSubtitle,
          ...entry.bullets,
        ].join(" ");
        const dates = range.exec(text);
        if (
          finished.test(text) ||
          (dates && (Number(dates[1]) > year || Number(dates[2]) < year))
        )
          return false;
        return (
          studying.test(text) ||
          Number(dates?.[2]) > year ||
          Number(expected.exec(text)?.[1]) > year
        );
      }),
  );
  return {
    enrolled: enrolled === true,
    weeklyHours: weeklyHoursOffered(job),
    germanJob:
      job.places.some(
        (place) =>
          germany.test(place) ||
          /\bDE\b/.test(place) ||
          places.some(
            (name) =>
              place.split(/[,(/]/)[0].trim().toLowerCase() ===
              name.toLowerCase(),
          ),
      ) ||
      (job.source === "ba" && !job.places.length),
  };
}

export function applicantAnswer(
  label: string,
  facts: ReturnType<typeof applicantFacts>,
) {
  if (weeklyHoursQuestion.test(label) && !hoursQualification.test(label))
    return facts.weeklyHours;
  if (
    enrollment.test(label) &&
    !enrollmentDetails.test(label) &&
    !finished.test(label)
  )
    return facts.enrolled ? "Yes" : "";
  if (
    !authorization.test(label) ||
    restrictedAuthorization.test(label) ||
    /\bnot (?:legally )?(?:authori[sz]ed|eligible)|nicht berechtigt/i.test(
      label,
    )
  )
    return "";
  const scope = /\b(?:in|im)\s+([^?.!,;]+)/i.exec(label)?.[1];
  if (
    scope &&
    !/^(?:(?:the|this) country(?: where (?:the|this) (?:role|job|position) is based)?|(?:the|this) location|diesem land|germany(?: only)?|deutschland(?: zu arbeiten)?)\s*$/i.test(
      scope,
    )
  )
    return "";
  return germany.test(label) || facts.germanJob ? "Yes" : "";
}
