<div align="center">

# Falcon

**Falcon is still under development.**

### A desktop workspace for finding, tailoring, and tracking job applications in Germany.

[**Getting started**](#getting-started) · [**Job sources**](#job-sources) · [**AI and integrations**](#ai-and-integrations) · [**Build from source**](#build-from-source) · [**Privacy**](#privacy)

**Version 1.0.0**

</div>

Falcon brings job search, CVs, and applications into one desktop app. Set your search preferences once, review the postings Falcon finds, and choose when to apply. You can keep using your original CV or let Falcon tailor it to individual postings.

## Getting started

1. Run Falcon from source using the commands below. The setup wizard saves your progress so you can pick up where you left off.
2. Choose whether to use the same CV for every application or tailor it to each posting. Connect an AI provider and review the models for each task.
3. Upload your PDF to use it unchanged, or upload a self-contained LaTeX `.tex` file for tailoring. Falcon previews the English and German versions in the tailoring workflow. Add your application answers and any additional documents you want Falcon to have available.
4. Pick your fields, job types, and locations. Set a search interval, choose your sources, and connect BrowserOS Neo for applications or Gmail for replies.
5. Finish setup and start your first search. Review matches in **Jobs** and follow submissions and replies in **Applications**.

## Job sources

| Access | Sources |
| --- | --- |
| Free | Arbeitnow, Bundesagentur für Arbeit, XING, and Stellenwerk |
| Optional Apify connection | LinkedIn, Indeed, and StepStone |

Falcon waits until it finishes collecting postings before starting the timer for the next search. Sorting, tailoring, and applying run in separate queues. **Sources** shows the result of each board's last search, and **Activity** keeps the search and task history.

## AI and integrations

| Connection | What Falcon uses it for |
| --- | --- |
| Codex or Claude Code | Uses a signed-in local CLI with your subscription. |
| OpenAI or Anthropic API | Uses your API key and lists eligible API models using Models.dev. |
| BrowserOS Neo | Opens employer sites and fills supported application forms. |
| Gmail | Reads messages through Google OAuth and matches replies to your applications. |
| Jev | Optionally assists with job sorting and inbox matching. |
| Apify | Runs the enabled paid job sources within their configured result budgets. |

Choose a route for sorting, tailoring, applying, and matching replies. Falcon can pause an application when an employer needs information you haven't saved or requires verification in the browser.

## Build from source

Use Node.js 24 and npm. For subscription access, install and sign in to the Codex or Claude Code CLI before connecting it in Falcon.

```sh
git clone https://github.com/MohamedAMAH/Falcon.git
cd Falcon
npm ci
npm start
```

| Command | What it does |
| --- | --- |
| `npm run typecheck` | Checks the desktop and renderer TypeScript projects. |
| `npm run build` | Builds the Electron main process and renderer. |
| `npm test` | Builds the app and runs the unit tests. |
| `npm run package:release` | Builds the installer or package for the target operating system. |

Packaging is configured for Windows and Linux. A Windows release build produces `Falcon Setup.exe`, and a Linux release build produces an AppImage. Falcon downloads the Tectonic LaTeX compiler when the tailoring workflow first needs it.

## Repository layout

| Path | Contents |
| --- | --- |
| `src/main/` | Electron, SQLite, job sources, background queues, and integrations. |
| `src/renderer/` | The React interface, setup wizard, and dashboard. |
| `src/shared/` | Types and utilities shared by the desktop and renderer. |
| `assets/` | The Falcon mark and desktop and tray icons. |
| `tests/` | Unit and integration tests. |

## Privacy

Falcon keeps your workspace, imported documents, and application history on your device. It uses operating-system-backed encryption to protect saved secrets. Features you enable may send relevant CV content, job postings, or message excerpts to your chosen providers. Gmail access is read-only. Falcon shares application details and attachments with employers when you submit through their sites.
