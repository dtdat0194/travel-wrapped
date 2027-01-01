import { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { computeStats } from '../engine/timeline.ts';
import { countryName } from '../data/places.ts';
import { useStore } from '../store/store.ts';
import { decimal, distance, distanceValue, monthName, number, plural, saveBlob } from './format.ts';
import { Flag, ICON, ModeIcon } from './kit.tsx';

/** Distance drawn as turns around the Earth: full rings, then the part-finished one. */
function Laps({ laps }: { laps: number }) {
  const full = Math.floor(laps);
  const shown = Math.min(full, 6);
  const part = laps - full;
  const C = 2 * Math.PI * 9;
  return (
    <span className="laps" aria-hidden>
      {Array.from({ length: shown }, (_, i) => <svg key={i} viewBox="0 0 22 22"><circle cx="11" cy="11" r="9" /></svg>)}
      {shown === full && (
        <svg viewBox="0 0 22 22"><circle cx="11" cy="11" r="9" className="ghost" /><circle cx="11" cy="11" r="9" strokeDasharray={`${Math.max(1.5, part * C)} ${C}`} transform="rotate(-90 11 11)" /></svg>
      )}
    </span>
  );
}

export function Summary() {
  const trip = useStore((s) => s.trip);
  const routes = useStore((s) => s.routes);
  const [busy, setBusy] = useState(false);
  const stats = useMemo(() => (trip.stops.length > 1 ? computeStats(trip, routes) : null), [trip, routes]);
  const unit = trip.settings.unit;

  if (!stats) return <p className="blank">Add at least two stops to see your year in numbers.</p>;

  const download = async () => {
    setBusy(true);
    try {
      const { exportPoster } = await import('../engine/export.ts');
      const { blob, filename } = await exportPoster(trip, routes);
      saveBlob(blob, filename);
    } catch (e) {
      console.error(e);
      useStore.getState().toast('The image wasn’t created. Check your network and try again.', { tone: 'error' });
    }
    setBusy(false);
  };

  const legKm = trip.stops.slice(0, -1).map((_, i) => routes[i]?.km ?? 0);
  const maxKm = Math.max(1, ...legKm);
  const bars = Array.from({ length: Math.max(44, legKm.length) }, (_, i) => 1 + Math.round(4 * Math.sqrt(legKm[(i * (i < legKm.length ? 1 : 7)) % legKm.length] / maxKm)));
  const rows: [string, string, string?][] = [];
  if (stats.longest) rows.push(['Longest route', distance(stats.longest.km, unit), `${stats.longest.from} → ${stats.longest.to}`]);
  if (stats.furthest && stats.furthest.km > 1) rows.push(['Farthest from start', distance(stats.furthest.km, unit), stats.furthest.name]);
  if (stats.mostVisited && stats.mostVisited.count > 1) rows.push(['Most visited', plural(stats.mostVisited.count, 'time'), stats.mostVisited.name]);
  if (stats.busiestMonth) rows.push(['Busiest month', monthName(stats.busiestMonth.month), plural(stats.busiestMonth.count, 'stop')]);

  return (
    <div className="summary">
      <article className="pass" aria-label={`${trip.year} summary`}>
        <header><b>{trip.title}</b><span>{trip.year}</span></header>
        <div className="pass-total">
          <strong data-long={distanceValue(stats.totalKm, unit).length > 6 || undefined}>{distanceValue(stats.totalKm, unit)}<small>{unit}</small></strong>
          <p><Laps laps={stats.earthLaps} />{decimal(stats.earthLaps)} times around the Earth</p>
        </div>
        <div className="pass-split">
          <div className="split-bar" aria-hidden><i style={{ flexGrow: stats.flightKm }} /><i style={{ flexGrow: stats.driveKm }} /></div>
          <div className="split-text">
            <span><ModeIcon mode="flight" /><b>{number(stats.flights)}</b> {stats.flights === 1 ? 'flight' : 'flights'}<small>{distance(stats.flightKm, unit)}</small></span>
            <span><ModeIcon mode="car" /><b>{number(stats.drives)}</b> {stats.drives === 1 ? 'drive' : 'drives'}<small>{distance(stats.driveKm, unit)}</small></span>
          </div>
        </div>
        <dl className="board">
          {rows.map(([k, v, d]) => <div key={k}><dt>{k}{d && <small title={d}>{d}</small>}</dt><dd>{v}</dd></div>)}
        </dl>
        <div className="pass-tear" aria-hidden />
        <div className="pass-stub">
          <div className="stub-nums"><span><b>{stats.places}</b> {stats.places === 1 ? 'place' : 'places'}</span><span><b>{stats.countries.length}</b> {stats.countries.length === 1 ? 'country' : 'countries'}</span></div>
          <ul className="stub-flags" aria-label={stats.countries.map(countryName).join(', ')}>{stats.countries.map((c) => <li key={c}><Flag iso={c} large /></li>)}</ul>
          {/* Bar widths come from the leg distances, so every trip prints its own code. */}
          <div className="barcode" aria-hidden>{bars.map((w, i) => <i key={i} style={{ flexGrow: w }} />)}</div>
        </div>
      </article>
      <button className="btn btn-wide" disabled={busy} onClick={download}><Download {...ICON} size={16} />{busy ? 'Creating image…' : 'Download summary image'}</button>
    </div>
  );
}
