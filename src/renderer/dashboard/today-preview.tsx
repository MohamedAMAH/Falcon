/* Design preview of Today with sample data from several searches. It renders
   the real Today screen through a stand-in dashboard context, so every card
   is filled. Buttons that would change something do nothing here. */
import type { Application, QuotaWindow, SearchRun } from "../../shared/types";
import type { ActivityItem, Attention, DashboardJob, Source } from "./data";
import { DashContext, useDash, type Dash } from "./state";
import type { Credits } from "./metrics";
import { Today } from "./today";

const now = Date.now();
const hoursAgo = (hours: number) =>
  new Date(now - hours * 3_600_000).toISOString();
const inHours = (hours: number) =>
  new Date(now + hours * 3_600_000).toISOString();

const places = [
  { name: "Dortmund", hint: "On site · Hybrid · Remote", tone: "p1" },
  { name: "Ruhrgebiet", hint: "On site · Hybrid · Remote", tone: "p2" },
  { name: "Rhein-Ruhr", hint: "On site · Hybrid · Remote", tone: "p3" },
  {
    name: "Nordrhein-Westfalen",
    hint: "On site · Hybrid · Remote",
    tone: "p4",
  },
  { name: "Deutschland", hint: "Remote", tone: "p5" },
];
const rankedPlaces = [
  ...places,
  { name: "Other", hint: "Outside your ranked places", tone: "p-other" },
];

let nextId = 9000;
const job = (fields: Partial<DashboardJob>): DashboardJob => ({
  id: nextId++,
  title: "Software Engineer",
  company: "Sample GmbH",
  city: "Dortmund",
  place: 0,
  mode: "Hybrid",
  kind: "Werkstudent",
  source: "Arbeitsagentur",
  sourceIds: ["ba"],
  hoursAgo: 3,
  postedHoursAgo: 20,
  isNew: false,
  verdict: "possible",
  reason: "Backend work in a stack close to yours.",
  draft: "none",
  stage: "none",
  ...fields,
});

const jobs: DashboardJob[] = [
  job({
    title: "Werkstudent Backend Development (Go)",
    company: "Emscher Data GmbH",
    hoursAgo: 1,
    isNew: true,
    verdict: "strong",
    reason:
      "Go services and Kubernetes, the stack you used at Orange Business.",
    source: "XING",
    sourceIds: ["xing"],
  }),
  job({
    title: "Junior Software Engineer, Data Platform",
    company: "Phoenix Logistics IT",
    kind: "Full time",
    hoursAgo: 2,
    isNew: true,
    verdict: "strong",
    reason: "Python pipelines and AWS; entry level, no German level named.",
  }),
  job({
    title: "Full Stack Developer (React, Node.js)",
    company: "Ruhrwerk Digital",
    city: "Bochum",
    place: 1,
    kind: "Full time",
    hoursAgo: 4,
    isNew: true,
    verdict: "strong",
    reason: "Next.js and Node like your freelance platforms; hybrid in Bochum.",
    source: "Stellenwerk",
    sourceIds: ["stellenwerk"],
  }),
  job({
    title: "Werkstudent Machine Learning Engineering",
    company: "Lumen Robotics",
    city: "Düsseldorf",
    place: 2,
    hoursAgo: 6,
    isNew: true,
    verdict: "strong",
    reason: "BLE localization with ML is close to your graduation project.",
    draft: "ready",
  }),
  job({
    title: "Masterarbeit: LLM-gestützte Dokumentenanalyse",
    company: "Fraunhofer ISST",
    hoursAgo: 7,
    isNew: true,
    kind: "Thesis",
    verdict: "possible",
    reason: "Thesis with LLM tooling; German documents but English team.",
  }),
  job({
    title: "Software Developer C# / .NET",
    company: "Westfalen Systems",
    city: "Münster",
    place: 3,
    kind: "Full time",
    hoursAgo: 9,
    isNew: true,
    verdict: "possible",
    reason: ".NET is new to you, but the role is junior and pairs with Python.",
    source: "Indeed",
    sourceIds: ["indeed"],
  }),
  job({
    title: "Backend Engineer (Remote, Germany)",
    company: "Kontor Cloud",
    city: "Berlin",
    place: 4,
    mode: "Remote",
    kind: "Full time",
    hoursAgo: 11,
    isNew: true,
    verdict: "possible",
    reason: "Fully remote Kotlin backend; asks for 2 years, close enough.",
    source: "LinkedIn",
    sourceIds: ["linkedin"],
  }),
  job({
    title: "Senior Platform Engineer",
    company: "Rheinmetall Digital",
    city: "Köln",
    place: 2,
    kind: "Full time",
    hoursAgo: 12,
    isNew: true,
    verdict: "filtered",
    reason: "Asks for 5 years of platform experience.",
  }),
  job({
    title: "IT Support Specialist",
    company: "Stadtwerke Hagen",
    city: "Hagen",
    place: 1,
    kind: "Full time",
    hoursAgo: 14,
    isNew: true,
    verdict: "filtered",
    reason: "Helpdesk work without coding.",
  }),
  job({
    title: "Werkstudent Softwareentwicklung",
    company: "adesso SE",
    hoursAgo: 30,
    verdict: "strong",
    draft: "approved",
    stage: "to-apply",
  }),
  job({
    title: "Software Engineer (Werkstudent)",
    company: "Kassenwerk GmbH",
    hoursAgo: 120,
    verdict: "strong",
    stage: "interview",
    stageNote: "Interview invitation · 9 December, 10:00",
  }),
  job({
    title: "Junior Python Developer",
    company: "Signalturm Netze",
    city: "Essen",
    place: 1,
    kind: "Full time",
    hoursAgo: 200,
    verdict: "strong",
    stage: "offer",
    stageNote: "Offer received · reply by 12 December",
  }),
  job({
    title: "Werkstudent Data Engineering",
    company: "Emscher Data GmbH",
    hoursAgo: 220,
    verdict: "possible",
    stage: "applied",
    stageNote: "Applied 25 November · follow up on 6 December",
  }),
  job({
    title: "Data Analyst (m/w/d)",
    company: "Ruhr Analytics",
    city: "Duisburg",
    place: 1,
    hoursAgo: 260,
    verdict: "possible",
    stage: "applied",
    stageNote: "Applied 28 November",
  }),
  job({
    title: "Frontend Developer (Angular)",
    company: "Lippe Software",
    city: "Detmold",
    place: 3,
    hoursAgo: 300,
    verdict: "possible",
    stage: "rejected",
    stageNote: "Rejected 1 December",
  }),
];

const attention: Attention[] = [
  {
    id: "preview-reconnect",
    kind: "reconnect",
    title: "Gmail needs to be reconnected",
    detail: "Google stopped accepting the saved sign-in.",
    action: "Reconnect",
    problem: true,
  },
  {
    id: "preview-source",
    kind: "source",
    title: "LinkedIn failed in the last search",
    detail: "Apify rejected the token (HTTP 401).",
    action: "View source",
    problem: true,
  },
  {
    id: "preview-reply",
    kind: "reply",
    title: "Interview invitation from Kassenwerk",
    detail: "9 December at 10:00 · Software Engineer (Werkstudent)",
    action: "Open reply",
    jobId: jobs[10].id,
  },
  {
    id: "preview-captcha",
    kind: "captcha",
    title: "Solve a check on the Kontor Cloud form",
    detail: "Falcon filled the form and stopped at a CAPTCHA.",
    action: "Open form",
    jobId: jobs[6].id,
  },
  {
    id: "preview-draft",
    kind: "draft",
    title: "Drafts to review · Werkstudent Machine Learning Engineering",
    detail: "Lumen Robotics",
    action: "Review",
    jobId: jobs[3].id,
  },
];

const source = (fields: Partial<Source>): Source => ({
  id: "ba",
  name: "Bundesagentur für Arbeit",
  kind: "Free job board",
  paid: false,
  state: "ok",
  found: 0,
  fresh: 0,
  lastRun: hoursAgo(0.4),
  note: "",
  budget: 0,
  ...fields,
});
const sources: Source[] = [
  source({ id: "arbeitnow", name: "Arbeitnow", found: 84, fresh: 3 }),
  source({ id: "ba", found: 412, fresh: 11 }),
  source({ id: "xing", name: "XING", found: 167, fresh: 6 }),
  source({
    id: "stellenwerk",
    name: "Stellenwerk",
    state: "limited",
    found: 96,
    fresh: 4,
    note: "Still reading older listings",
  }),
  source({
    id: "linkedin",
    name: "LinkedIn through Apify",
    kind: "Apify",
    paid: true,
    state: "failed",
    error: "Apify rejected the token (HTTP 401).",
    budget: 20,
  }),
  source({
    id: "indeed",
    name: "Indeed through Apify",
    kind: "Apify",
    paid: true,
    found: 20,
    fresh: 2,
    budget: 20,
  }),
  source({
    id: "stepstone",
    name: "StepStone through Apify",
    kind: "Apify",
    paid: true,
    state: "off",
    budget: 30,
  }),
];

const day = new Intl.DateTimeFormat("en-GB", { dateStyle: "long" });
const time = new Intl.DateTimeFormat("en-GB", { timeStyle: "short" });
const activityEntry = (
  hours: number,
  lane: ActivityItem["lane"],
  text: string,
  error = false,
  jobId?: number,
): ActivityItem => {
  const at = new Date(now - hours * 3_600_000);
  return { at: time.format(at), day: day.format(at), lane, text, error, jobId };
};
const activity: ActivityItem[] = [
  activityEntry(
    0.4,
    "Search",
    "Search finished. 26 new postings from 6 sources.",
  ),
  activityEntry(0.4, "Search", "LinkedIn returned HTTP 401.", true),
  activityEntry(
    0.6,
    "Sorting",
    "Sorted a posting with gpt-6.2-sol.",
    false,
    jobs[0].id,
  ),
  activityEntry(
    0.7,
    "Sorting",
    "Sorted a posting with gpt-6.2-sol.",
    false,
    jobs[1].id,
  ),
  activityEntry(
    1.3,
    "Tailoring",
    "Tailored application documents with gpt-6.2-sol.",
    false,
    jobs[3].id,
  ),
  activityEntry(
    2.1,
    "Applying",
    "Stopped at a CAPTCHA on the Kontor Cloud form.",
    true,
    jobs[6].id,
  ),
  activityEntry(
    3.5,
    "Inbox",
    "Matched an application email with gpt-6.2-sol.",
    false,
    jobs[10].id,
  ),
  activityEntry(
    5,
    "Search",
    "Search finished. 31 new postings from 6 sources.",
  ),
  activityEntry(
    21,
    "Applying",
    "Submitted the application to Ruhr Analytics.",
    false,
    jobs[13].id,
  ),
  activityEntry(
    26,
    "Inbox",
    "Receipt from Ruhr Analytics matched to Data Analyst.",
    false,
    jobs[13].id,
  ),
];

const quota: QuotaWindow[] = [
  { label: "5 hour limit", usedPercent: 38, resetsAt: inHours(2.5) },
  { label: "Weekly limit", usedPercent: 64, resetsAt: inHours(70) },
];

const credits: Credits = {
  apify: { usedUsd: 3.42, totalUsd: 5 },
  jev: { used: 1240, total: 5000 },
};

const application = (jobId: number, submittedHours: number): Application => ({
  jobId,
  route: "https://jobs.example.com/apply",
  draftId: null,
  state: "submitted",
  details: "",
  reference: null,
  thread: null,
  submittedAt: hoursAgo(submittedHours),
  remindedOn: null,
  snoozedUntil: null,
  dismissed: false,
});

export function TodayPreview() {
  const dash = useDash();
  const searches = [
    {
      id: 1,
      started: hoursAgo(0.5),
      finished: hoursAgo(0.4),
      criteria: dash.data.settings.preferences,
      results: [],
    },
  ] satisfies SearchRun[];
  const preview: Dash = {
    ...dash,
    jobs,
    attention,
    sources,
    activity,
    places,
    rankedPlaces,
    searching: false,
    data: {
      ...dash.data,
      searches,
      quota,
      reminders: [jobs[12].id],
      paused: Object.fromEntries(
        Object.keys(dash.data.paused).map((lane) => [lane, false]),
      ) as typeof dash.data.paused,
      applications: [
        application(jobs[12].id, 30),
        application(jobs[13].id, 21),
        application(jobs[11].id, 50),
        application(jobs[14].id, 70),
      ],
      weeklyApplicationGoal: 10,
    },
    // Nothing on the preview changes real data.
    run: async () => true,
    openJob: () => {},
    select: () => {},
    search: () => {},
    markSeen: () => {},
  };
  return (
    <DashContext.Provider value={preview}>
      <span className="db-preview-tag">Preview · sample data</span>
      <Today credits={credits} />
    </DashContext.Provider>
  );
}
