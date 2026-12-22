# AGENTS.md

## Project overview

A hobby project experimenting with rendering a versatile dynamic timeline using a simple technology stack.

- Single page application; `index.html` is the entry point and only page.
- All processing happens in the browser; there is no server-side rendering or processing.
- Languages: HTML, vanilla JavaScript, and CSS only.
- Static site, deployed via GitHub Pages. No build step.

## Dependencies

- **Alpine.js is the only allowed dependency.** Do not introduce any other library or framework.
- No CSS framework, charting library, or validation library is used. Styling is plain CSS in `index.css`, the timeline is rendered with the native SVG DOM API, and timeline data validation is hand-written in `validators.js`.

## Project structure

- `index.html` — entry point and only page of the application.
- `index.css` — top-level, non-component styling.
- `index.js` — main entry point and main application logic (canvas resizing, SVG timeline rendering, scales and axes).
- `ViewModels/` — Alpine.js view models, one per file (`timelineSelect.js`, `timelineForm.js`).
- `Services/` — data access layer. `timelineDataSource.js` defines the timeline data source seam: all reads/writes go through the `timelineDataSource` object (async `list`/`get`/`create`/`update`). The current implementation is backed by the in-memory `dataSets` loaded from `Data/`. To swap in a backend API, implement the same interface and change the assignment at the bottom of the file.
- `Data/` — JS files that push objects onto the global `dataSets` array; these simulate data coming from a server.
- `validators.js` — hand-written schema validation for timeline data, including the `flexible-date` format (`YYYY` or `YYYY-MM-DD`). Exposes `validateTimelineData(data)` returning `{ valid, errors }`.

## Conventions

- Use the latest versions of languages/libraries supported by common browsers.
- Use standard naming such that entity names are consistent across the entire solution.
- Timeline data schema: a dataset has `text` (title) and an `xAxis` with `elements`, each having `text` and `spans`; spans carry `category`, `start`, optional `end`, and `priority`. Dates may be `YYYY` (number or string) or `YYYY-MM-DD`.

## Running locally

Serve the directory over HTTP (don't rely on `file://`) and open it in a browser:

```bash
python3 -m http.server 8000
```

An internet connection is required, as libraries load from CDNs.