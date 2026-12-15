# Repository Guidelines

Falcon is an Electron desktop app for finding jobs in Germany and managing applications. Use Node.js 24 and npm from the repository root.

Use this file for repository guidance. Keep generated Graphify output in the ignored `graphify-out/` directory.

## Architecture

- `src/main/index.ts` wires Electron startup and IPC. Keep the preload bridge in `src/main/preload.cts`. Define command, snapshot, and desktop API types in `src/shared/contracts/`.
- `src/main/features/` contains application logic. `workflow/` handles scheduling and queues. `workspace/` builds the snapshots sent to the renderer. `integrations/` contains provider and source adapters.
- `src/main/storage/` owns SQLite, migrations, and queries. Use named storage operations from features. Preserve existing workspace data and transaction boundaries.
- `src/renderer/` contains React setup, dashboard screens, shared controls, and workspace state. Access desktop functions through the preload API. Shared code must also work in the renderer. The Today first-search state is a centered, cardless `.db-start` block (`is-start` page); the old `.db-firstrun` card styles are unused.

## Search and Sorting

- Define selectable specialties and focused title queries in `src/shared/occupations.ts`. Preserve the interpretation of saved broad selections and use the shared vocabulary in source adapters. Keep consulting, sales, and support separate from hands-on development.
- Search terms come from primary specialties. Keep title aliases in `src/shared/role-relevance.ts` and use secondary specialties for related results.
- Use `src/shared/posting-freshness.ts` for publication windows and deadline checks. Known expired jobs stay out of recommendations and model sorting. BA and paid sources cap requests and rotate search phrases. Deep search uses enabled free sources and keeps regular discovery checkpoints separate. Track collection outcomes in Activity.
- Keep vacancy availability separate from candidate fit. Explicit closure archives a posting. Transport errors leave availability unverified. Retention and preference filters leave application history intact.
- Add public Greenhouse and Lever boards through Sources. Keep their adapters in `src/main/integrations/job-sources/`. Only match requisition IDs inside a verified recruitment platform and board.
- Keep role relevance separate from candidate suitability. Related and uncertain work remains available in Jobs. Preserve user decisions when reassessing a posting, and validate mandatory experience and German-language blockers against posting evidence.
- Jev observes role, seniority, employment, German requirements, and responsibilities on ambiguous postings. Use posting text and role preferences. The configured sorting model makes the final decision.
- Benchmark paid adapters with single-source runs. Paid-source limits reserve maximum possible charges. API model limits use conservative estimates and account for in-flight requests. Keep provider totals distinct from local allocations.
- When changing prompt structure, verify cache usage with different postings sharing the same CV and instructions. Track returned cached tokens before forecasting savings.

## Development and Verification

- `npm ci` installs dependencies. `npm start` builds and launches the app.
- Run `npm run typecheck`, `npm run lint`, and `npm test` for source changes. The test command builds the app and runs search, sorting, and provider regression checks.
- Use `npm run package` for an unpacked build and `npm run package:release` for release artifacts. Use isolated profiles and synthetic CVs for smoke tests. Keep generated reports and scratch probes under `test-results/`. Workflow backups contain the SQLite database. Keep referenced documents and application files with any full workspace backup.

## Style and Reviews

Use two-space indentation, double quotes, semicolons, and Prettier. Use PascalCase for components and kebab-case for modules. Include `.js` extensions in desktop and shared TypeScript imports. Write commit subjects as professional past-tense English sentences ending with a period. Summarize behavior changes and checks in pull requests.

Use BrowserOS Neo for all web searches instead of native web search. Use BrowserOS Neo for other browser work whenever available.

Whenever you finish adding or editing something in a repository, update its AGENTS.md to reflect what changed.
