import { createTitleRoleClassifier, seniorTitle } from "../../shared/role-relevance";
import { dayMs, pastDeadline } from "../../shared/posting-freshness";
import { normalizeFields } from "../../shared/occupations";
import {
  areaCityNames,
  foldPlace,
  germanPostingCity,
  nationwidePlace,
  placeLabel,
  stateCityNames,
} from "../../shared/places";
import {
  classifyOpportunities,
  opportunityLabel,
  preferredOpportunityTypes,
  primaryOpportunity,
} from "../../shared/opportunities";
import { gmailActivity } from "../../shared/gmail-activity";
import { favoriteEmployers, isEmployer } from "../../shared/employers";
import type {
  Application,
  JobSummary,
  QueueItem,
  SessionLog,
  Snapshot,
} from "../../shared/types";
import { stamp } from "../ui";
import type { ActivityItem, Attention, DashboardJob, Source } from "./data";

export const laneLabels = {
  sorting: "Sorting",
  tailoring: "Tailoring",
  applying: "Applying",
} as const;

export const applicationLabels: Record<Application["state"], string> = {
  queued: "Queued",
  "needs-input": "Needs input",
  "entry-point": "Application ready",
  uncertain: "Outcome uncertain",
  submitted: "Submitted",
  interview: "Interview",
  offer: "Offer",
  rejected: "Rejected",
};

export const isActive = (task: QueueItem) =>
  task.state === "queued" ||
  task.state === "running" ||
  task.state === "waiting";

const verdicts = {
  "Strong match": "strong",
  "Possible match": "possible",
  "Filtered out": "filtered",
} as const;

export const modes = {
  "on-site": "On site",
  hybrid: "Hybrid",
  remote: "Remote",
} as const;

/* Work modes always read in the same order: On site, Hybrid, Remote. */
export function modeList(
  list: readonly (keyof typeof modes)[],
  separator = " · ",
) {
  return (Object.keys(modes) as (keyof typeof modes)[])
    .filter((mode) => list.includes(mode))
    .map((mode) => modes[mode])
    .join(separator);
}

export function matchesSource(job: DashboardJob, key: string) {
  return job.sourceIds.includes(key);
}

const hoursSince = (value: string, now: number) =>
  Math.max(0, (now - Date.parse(value)) / 3_600_000);

const cleanLocation = (value: string) =>
  foldPlace(value).split(/[,()]/)[0].trim();

function matchingPlace(
  job: JobSummary,
  choices: ReturnType<typeof preparePlaces>,
) {
  const names = job.places.map((name) =>
    cleanLocation(germanPostingCity(name) ?? name),
  );
  const mode = job.mode;
  const rank = choices.findIndex(
    ({ place, names: included, nationwide }) =>
      (!mode || place.modes.includes(mode)) &&
      (names.some((name) => included.has(name)) ||
        (nationwide && !!mode && (names.length > 0 || mode === "remote"))),
  );
  return rank < 0 ? choices.length : rank;
}

function preparePlaces(places: Snapshot["settings"]["preferences"]["places"]) {
  return places.map((place) => ({
    place,
    nationwide: place.kind === "region" && place.name === nationwidePlace.name,
    names: new Set(
      [place.name, ...areaCityNames(place), ...stateCityNames(place)].map(
        cleanLocation,
      ),
    ),
  }));
}

function stage(application: Application | undefined, job: DashboardJob) {
  if (!application) return job.draft === "approved" ? "to-apply" : "none";
  switch (application.state) {
    case "interview":
    case "offer":
    case "rejected":
      return application.state;
    case "submitted":
      return "applied";
    default:
      return "applying";
  }
}

const dayFormat = new Intl.DateTimeFormat(undefined, {
  dateStyle: "long",
  timeZone: "Europe/Berlin",
});
const timeFormat = new Intl.DateTimeFormat(undefined, {
  timeStyle: "short",
  timeZone: "Europe/Berlin",
});

export function activityDate(timestamp: string) {
  const date = new Date(timestamp);
  return { day: dayFormat.format(date), at: timeFormat.format(date) };
}

export function workflowStages(data: Snapshot) {
  const off = data.stagesOff ?? {};
  return {
    search: { on: !off.search, paused: !!data.searchPaused },
    sorting: { on: !off.sorting, paused: data.paused.sorting },
    tailoring: {
      on: data.settings.profile.cvMode !== "original-pdf",
      paused: data.paused.tailoring,
    },
    applying: { on: off.applying === false, paused: data.paused.applying },
    inbox: {
      on: !off.inbox && data.connections.some(({ kind }) => kind === "gmail"),
      paused: !!data.inboxPaused,
    },
  };
}

/* Dashboard tasks and their wording for the activity log. */
const sessionPhrases: Record<string, [done: string, doing: string]> = {
  "sort posting": ["sorted a posting", "sorting a posting"],
  "tailor documents": ["tailored application documents", "tailoring documents"],
  "match application answers": [
    "matched saved application answers",
    "matching form questions",
  ],
  "match application email": ["matched an application email", "matching email"],
};

const sessionKey = (task: string) =>
  task.replaceAll("-", " ").trim().toLowerCase();

function sessionSentence(session: SessionLog, job?: JobSummary) {
  const { task, model, outcome } = session;
  if (sessionKey(task) === "sort posting") {
    const posting = job
      ? [job.title, job.company].filter(Boolean).join(" at ")
      : session.jobId
        ? `Posting #${session.jobId}`
        : "Posting";
    if (/^accepted$/i.test(outcome)) {
      if (session.verdict) return `${session.verdict} · ${posting}`;
      const current = job?.decision?.verdict;
      return `Sorted ${posting}.${current ? ` Current fit is “${current}”.` : ""}`;
    }
    return `${posting} · ${outcome}.`;
  }
  const [done, doing] = sessionPhrases[sessionKey(task)];
  if (/^accepted$/i.test(outcome)) {
    const result = `Falcon ${done}.`;
    return model ? `${result} It used ${model}.` : result;
  }
  if (/malformed|invalid json/i.test(outcome))
    return `The model returned an invalid answer. Falcon could not finish ${doing}.`;
  if (/limit/i.test(outcome))
    return `Falcon could not finish ${doing}. The subscription limit was reached.`;
  return `The model session failed. Falcon could not finish ${doing}.`;
}

function activityMessage(message: string) {
  const text = message.replace(/\s+/g, " ").trim();
  switch (text) {
    case "Could not reach Gmail.":
      return gmailActivity.network;
    case "Reconnect Gmail in Connections.":
      return gmailActivity.reconnect;
    case "Enable the Gmail API in Google Cloud.":
      return gmailActivity.apiDisabled;
    case "Gmail credentials could not be opened.":
      return gmailActivity.credentials;
    case "Gmail inbox check failed.":
      return gmailActivity.failed;
  }
  const oldGmail =
    /^(?:Reconnect needed for [^\s@]+@\S+?\.|[^\s@]+@\S+?(?:: | could not be checked\.)|A Gmail inbox could not be checked\.)/i;
  if (!oldGmail.test(text)) return text;
  if (/could not reach Google/i.test(text)) return gmailActivity.network;
  if (/Gmail API/i.test(text)) return gmailActivity.apiDisabled;
  if (
    /^Reconnect needed|rejected the (?:saved Gmail sign-in|OAuth client)|refused Gmail access|permission to read Gmail|Gmail credentials are incomplete/i.test(
      text,
    )
  )
    return gmailActivity.reconnect;
  return gmailActivity.failed;
}

function activityLane(text: string): ActivityItem["lane"] {
  if (text.startsWith("Sorting · ")) return "Sorting";
  if (/\binbox\b|\bmail\b|gmail/i.test(text)) return "Inbox";
  if (/tailor|draft/i.test(text)) return "Tailoring";
  if (/application|submission|applying|receipt/i.test(text)) return "Applying";
  if (/\bsort(?:ing)?\b|queued .* postings/i.test(text)) return "Sorting";
  if (/search|source/i.test(text)) return "Search";
  return "General";
}

export function fromSnapshot(data: Snapshot, now = Date.now()) {
  const preferredKinds = preferredOpportunityTypes(
    data.settings.preferences.opportunities,
  ).map(opportunityLabel);
  const choices = preparePlaces(data.settings.preferences.places);
  const isFavorite = favoriteEmployers(data.settings.sources);
  const hasFavorites = data.settings.sources.some(
    ({ id, enabled }) => enabled && isEmployer(id),
  );
  const places = choices.map(({ place }, index) => ({
    name: placeLabel(place),
    hint: modeList(place.modes),
    tone: "p" + ((index % 5) + 1),
  }));
  const rankedPlaces = [
    ...places,
    ...(hasFavorites
      ? [
          {
            name: "Favorite employers",
            hint: "Anywhere in Germany",
            tone: "p-favorite",
          },
        ]
      : []),
    { name: "Other", hint: "Outside your ranked places", tone: "p-other" },
  ];
  const applications = new Map(
    data.applications.map((item) => [item.jobId, item]),
  );
  const drafts = new Map<number, Snapshot["drafts"][number]>();
  for (const draft of data.drafts)
    if (!drafts.has(draft.jobId)) drafts.set(draft.jobId, draft);
  const sorting = new Set<number>();
  const tailoring = new Set<number>();
  for (const task of data.queues) {
    if (!isActive(task)) continue;
    if (task.lane === "sorting") sorting.add(task.jobId);
    if (task.lane === "tailoring") tailoring.add(task.jobId);
  }
  const sourceNames = new Map(
    data.settings.sources.map((source) => [source.id, source.label]),
  );
  const preferences = data.settings.preferences;
  const classifyTitle = createTitleRoleClassifier(preferences);
  const preferredOccupations = new Set(
    normalizeFields(preferences.occupations),
  );
  const avoidedOccupations = new Set(
    normalizeFields(preferences.avoidOccupations ?? []),
  );
  const jobs: DashboardJob[] = data.jobs.map((job) => {
    const draft = drafts.get(job.id);
    const application = applications.get(job.id);
    const types = preferredOpportunityTypes([
      ...new Set([
        ...(job.opportunity ? [job.opportunity] : []),
        ...(job.opportunityTypes ?? classifyOpportunities(job.title)),
      ]),
    ]);
    const kinds = types.map(opportunityLabel);
    const primary = primaryOpportunity(types);
    const origins = data.jobSources?.[job.id] ?? [job.source];
    const normalPlace = matchingPlace(job, choices);
    const favorite =
      normalPlace === choices.length &&
      hasFavorites &&
      isFavorite(job.company, origins) &&
      (origins.some(isEmployer) ||
        job.places.some(
          (name) =>
            germanPostingCity(name) ||
            /\b(?:Germany|Deutschland|DEU?)\b/i.test(name),
        ) ||
        job.sourceLocations?.some(({ country }) =>
          /^(?:DE|DEU|Germany|Deutschland)$/i.test(country),
        ));
    const decision = job.decision;
    let relevance = decision?.relevance;
    if (decision && decision.method !== "user") {
      if (
        decision.occupation &&
        (avoidedOccupations.has(decision.occupation) ||
          (relevance === "direct" &&
            preferredOccupations.size > 0 &&
            !preferredOccupations.has(decision.occupation)))
      )
        relevance = "adjacent";
      else if (!relevance && decision.verdict !== "Filtered out") {
        const role = classifyTitle(job);
        if (role.focus && !role.focusSelected && !role.match)
          relevance = "adjacent";
      }
    }

    const entry: DashboardJob = {
      id: job.id,
      title: job.title,
      company: job.company,
      city: job.places.join(" · "),
      place:
        normalPlace < choices.length
          ? normalPlace
          : favorite
            ? places.length
            : rankedPlaces.length - 1,
      mode: job.mode ? modes[job.mode] : null,
      kind: primary ? opportunityLabel(primary) : "Type unspecified",
      kinds: kinds.length ? kinds : ["Type unspecified"],
      source: sourceNames.get(job.source) ?? job.source,
      sourceIds: origins,
      hoursAgo: hoursSince(job.firstSeen, now),
      postedHoursAgo: hoursSince(job.postedAt ?? job.firstSeen, now),
      expired: pastDeadline(job, now),
      closed: job.availability?.status === "closed",
      agedOut: Boolean(!application && data.settings.archiveAfterDays &&
        Date.parse(job.postedAt ?? job.firstSeen) < now - data.settings.archiveAfterDays * dayMs),
      outsidePreferences: Boolean(
        (preferences.strictLocation && choices.length && (normalPlace === choices.length || !job.mode)) ||
        (preferences.preferEarlyCareer && seniorTitle(job.title)),
      ),
      isNew:
        job.id > (data.jobsSeenThrough ?? 0) &&
        types.every((type) => job.id > (data.jobsSeenByType?.[type] ?? 0)),
      verdict: job.decision ? verdicts[job.decision.verdict] : "pending",
      relevance,
      sorting: !job.decision && sorting.has(job.id),
      blockers: job.decision?.blockers?.map(({ kind }) => kind),
      reason: job.decision?.reason ?? job.review ?? "Waiting for sorting.",
      draft: tailoring.has(job.id)
        ? "tailoring"
        : draft?.approvedAt
          ? "approved"
          : draft
            ? "ready"
            : "none",
      stage: "none",
      stageNote: application?.details || undefined,
    };
    entry.stage = stage(application, entry);
    return entry;
  });

  const results = new Map<
    string,
    {
      result: Snapshot["searches"][number]["results"][number];
      run: Snapshot["searches"][number];
    }
  >();
  for (const run of data.searches)
    for (const result of run.results)
      if (!results.has(result.source))
        results.set(result.source, { result, run });
  const sourceCounts = new Map<string, { found: number; fresh: number }>();
  for (const job of jobs) {
    for (const source of job.sourceIds) {
      const count = sourceCounts.get(source) ?? { found: 0, fresh: 0 };
      count.found++;
      if (job.isNew) count.fresh++;
      sourceCounts.set(source, count);
    }
  }
  const sources: Source[] = data.settings.sources.map((source) => {
    const last = results.get(source.id);
    const result = last?.result;
    const lastRunWasRetry = last?.run.retry === true;
    const savedCheck = data.sourceChecks?.[source.id];
    const check =
      savedCheck && savedCheck.afterRun >= (last?.run.id ?? 0)
        ? savedCheck
        : undefined;
    const inProgress =
      result?.state === "pending" || result?.state === "running";
    const failed =
      result?.state === "failed" ||
      (result?.state === "partial" &&
        result.message !== "Stopped by request." &&
        result.message !== "Interrupted by restart.");
    const state = !source.enabled
      ? "off"
      : inProgress
        ? "running"
        : check?.state === "ready"
          ? "ok"
          : check?.state === "failed" || result?.state === "failed"
            ? "failed"
            : !result
              ? "waiting"
              : ["capped", "budget", "partial"].includes(result.state)
                ? "limited"
                : "ok";
    const { found, fresh } = sourceCounts.get(source.id) ?? {
      found: 0,
      fresh: 0,
    };
    return {
      id: source.id,
      name: source.label,
      kind: isEmployer(source.id) || source.careerUrl
        ? "Company careers"
        : source.paid
          ? "Apify"
          : "Free job board",
      paid: source.paid,
      budget: source.budget,
      chargeLimitCents: source.chargeLimitCents,
      dailyChargeLimitCents: source.dailyChargeLimitCents,
      monthlyChargeLimitCents: source.monthlyChargeLimitCents,
      actorId: source.actorId,
      state,
      found,
      fresh,
      lastRun: last ? stamp(last.run.started) : null,
      lastRunWasRetry,
      retrying: check?.state === "checking",
      retryable:
        check?.state === "failed" || (check?.state !== "ready" && failed),
      retryFailed: check?.state === "failed",
      retrySucceeded: check?.state === "ready",
      note: result
        ? `${result.count} ${result.count === 1 ? "result" : "results"} · ${result.pages} ${result.pages === 1 ? "page" : "pages"}`
        : "",
      error:
        check?.state === "ready"
          ? undefined
          : (check?.error ?? (result?.message || undefined)),
    };
  });

  const attention: Attention[] = [];
  for (const source of sources)
    if (source.state === "failed")
      attention.push({
        id: "source-" + source.id,
        kind: "source",
        title: source.name + " failed",
        detail:
          source.error ?? source.lastRun ?? "No search details available.",
        action: "View source",
        problem: true,
      });
  for (const connection of data.connections)
    if (connection.gmailReconnectReason)
      attention.push({
        id: connection.id,
        kind: "reconnect",
        title: connection.label + " needs to be reconnected",
        detail: connection.gmailReconnectReason,
        action: "Reconnect",
        problem: true,
      });
  for (const job of jobs) {
    const application = applications.get(job.id);
    const reminder = data.reminders.includes(job.id);
    const detail = application?.details ?? "";
    const item = { jobId: job.id, id: "job-" + job.id };
    if (
      application &&
      ["uncertain", "needs-input", "entry-point"].includes(application.state)
    )
      attention.push({
        ...item,
        kind: "captcha",
        title: applicationLabels[application.state] + " · " + job.title,
        detail: detail || job.company,
        action: "View application",
      });
    else if (
      reminder ||
      application?.state === "interview" ||
      application?.state === "offer"
    )
      attention.push({
        ...item,
        kind: "reply",
        title:
          (reminder ? "Follow up" : applicationLabels[application!.state]) +
          " · " +
          job.company,
        detail: detail || job.title,
        action: "View application",
      });
    else if (!application && job.draft === "ready")
      attention.push({
        ...item,
        kind: "draft",
        title: "Drafts to review · " + job.title,
        detail: job.company,
        action: "Review",
      });
  }

  const jobsById = new Map(data.jobs.map((job) => [job.id, job]));
  const activity: ActivityItem[] = [
    ...data.activity.map(({ at, message, error }) => {
      const text = activityMessage(message);
      return { at, text, error, lane: activityLane(text) };
    }),
    ...data.sessions
      .filter(({ task }) => Object.hasOwn(sessionPhrases, sessionKey(task)))
      .slice(0, 100)
      .map((session) => {
        const job = jobsById.get(session.jobId ?? -1);
        const error = !/^accepted$/i.test(session.outcome);
        const sorted = sessionKey(session.task) === "sort posting" && !error;
        return {
          at: session.at,
          jobId: session.jobId ?? undefined,
          text: sorted && job ? job.title : sessionSentence(session, job),
          ...(sorted && { status: "Sorted" as const }),
          error,
          lane: /\bmail|inbox/i.test(session.task)
            ? ("Inbox" as const)
            : activityLane(session.task),
        };
      }),
  ]
    .sort((a, b) => b.at.localeCompare(a.at))
    .map((item) => ({
      ...item,
      timestamp: item.at,
      ...activityDate(item.at),
    }));

  const preferredJobs = preferredKinds.length
    ? jobs.filter((job) =>
        job.kinds.some((kind) => preferredKinds.includes(kind)),
      )
    : jobs;
  return {
    jobs,
    preferredJobs,
    preferredKinds,
    sources,
    activity,
    attention,
    places,
    rankedPlaces,
  };
}
