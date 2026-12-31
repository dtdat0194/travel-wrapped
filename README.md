# Travel Wrapped

Travel Wrapped is a static web app that animates a year of travel on a map. This first build covers the editor, adding places, per-leg travel options, and play/scrub animation.

The project uses original code, art, and branding. Map data comes from OpenStreetMap.

## Run locally

```bash
npm install
npm run dev
```

Open the URL Vite prints (usually `http://localhost:5173`).

```bash
npm test
npm run build
npm run preview
```

`npm run build` writes a static site to `dist/`. GitHub Pages can serve that folder later. This repo does not enable Pages yet.

## Using the editor

1. Search for a place and press **+**, or click a search result.
2. Click any point on the map to drop a stop. There is no place limit.
3. Drag stops in the left list to reorder them. Use × to remove a stop, and the undo/redo buttons (or Ctrl/Cmd+Z) to step back.
4. Click the connector between two stops to set that leg’s mode, vehicle icon, icon size, and line colour.
5. Press play, or drag the segmented timeline to scrub. The frame is computed from time, so any point on the timeline shows the matching camera, line, vehicle, and label.

The trip autosaves in the browser’s localStorage.

## Map services

All services are free and keyless:

- Map tiles: [OpenFreeMap](https://openfreemap.org/) Liberty style, with MapLibre GL
- Place search and reverse lookup: [Nominatim](https://nominatim.openstreetmap.org/), rate-limited to about one request per second
- Driving, walking, and cycling routes: [FOSSGIS OSRM](https://routing.openstreetmap.de/) and the [OSRM demo](https://router.project-osrm.org/) for driving

Train/transit and sea have no free global router here. Those modes, and any failed route request, fall back to a direct line and say so in the leg panel and places list.

Please keep Nominatim use light. The app caches lookups and waits between requests.

## Later builds

Paste/CSV import, photo GPS import, timing controls, map styles, layers, export, and music are planned for later pull requests.
