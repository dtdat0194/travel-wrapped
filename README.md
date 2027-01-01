# Tripwrap

Enter the trips of your year, watch them play on a globe, add music to places and export a video. Runs entirely in the browser, no account needed.

Live: https://dtdat0194.github.io/travel-wrapped/

```bash
npm install
npm run dev     # develop
npm test        # test
npm run build   # create dist/
```

Pushing to `main` publishes to GitHub Pages through GitHub Actions. Paths in the build are relative, so moving to a custom domain needs no code change.

## Data licences

- Satellite imagery, Sentinel-2 cloudless 2024 by EOX, is CC BY-NC-SA 4.0: **non-commercial use only**. Before charging money, switch to the 2016 version (CC BY 4.0) in `src/engine/mapstyle.ts` or buy a licence.
- Maps: OpenStreetMap, OpenFreeMap. Borders and cities: Natural Earth. Search: Photon, Nominatim. Driving routes: OSRM (demo server). Flags: flag-icons (MIT).
- The built-in music is original to this project, made with `scripts/music`. Uploaded music stays in the user's browser.
