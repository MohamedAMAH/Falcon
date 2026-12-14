# Repository Guidelines

Falcon is an Electron desktop app for finding jobs in Germany and managing applications. Use Node.js 24 and npm from the repository root.

Use this file for repository guidance. Keep generated Graphify output in the ignored `graphify-out/` directory.

## Architecture

- `src/main/index.ts` wires Electron startup and IPC. Keep the preload bridge in `src/main/preload.cts`. Define command, snapshot, and desktop API types in `src/shared/contracts/`.
- `src/main/features/` contains application logic. `workflow/` handles scheduling and queues. `workspace/` builds the snapshots sent to the renderer. `integrations/` contains provider and source adapters.
- `src/main/storage/` owns SQLite, migrations, and queries. Use named storage operations from features. Preserve existing workspace data and transaction boundaries.
- `src/renderer/` contains React setup, dashboard screens, shared controls, and workspace state. Access desktop functions through the preload API. Shared code must also work in the renderer.

## Search and Sorting

- Define selectable specialties and focused title queries in `src/shared/occupations.ts`. Preserve the interpretation of saved broad selections and use the shared vocabulary in source adapters. Keep consulting, sales, and support separate from hands-on development.
- Keep role relevance separate from candidate suitability. Related and uncertain work remains available in Jobs. Preserve user decisions when reassessing a posting, and validate mandatory experience and German-language blockers against posting evidence.
- Jev compares role relevance for ambiguous postings using posting text and role preferences. The configured sorting model makes the final decision.
- When changing prompt structure, verify cache usage with different postings sharing the same CV and instructions. Track returned cached tokens before forecasting savings.

## Development and Verification

- `npm ci` installs dependencies. `npm start` builds and launches the app.
- Run `npm run typecheck`, `npm run lint`, and `npm run build` for source changes. Run `node scripts/check-search-relevance.mjs` after building to exercise the focused search workflow with mock providers.
- Use `npm run package` for an unpacked build and `npm run package:release` for release artifacts. Use isolated profiles and synthetic CVs for smoke tests. Keep generated reports and scratch probes under `test-results/`.

## Style and Reviews

Use two-space indentation, double quotes, semicolons, and Prettier. Use PascalCase for components and kebab-case for modules. Include `.js` extensions in desktop and shared TypeScript imports. Write commit subjects as professional past-tense English sentences ending with a period. Summarize behavior changes and checks in pull requests.

Use BrowserOS Neo for all web searches instead of native web search. Use BrowserOS Neo for other browser work whenever available.

Whenever you finish adding or editing something in a repository, update its AGENTS.md to reflect what changed.
