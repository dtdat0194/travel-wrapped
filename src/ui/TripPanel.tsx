import { useEffect, useState } from 'react';
import { ClipboardList, CornerUpLeft, MapPin, Music } from 'lucide-react';
import { sampleTrip } from '../data/sample.ts';
import { useStore } from '../store/store.ts';
import type { Mode } from '../types.ts';
import { plural } from './format.ts';
import { ICON, ModeIcon, Segmented } from './kit.tsx';
import { refreshUserTracks } from './music.ts';
import { PasteDialog } from './PasteDialog.tsx';
import { PlaceSearch } from './PlaceSearch.tsx';
import { StopList } from './StopList.tsx';

export function TripPanel({ onSearchFocus }: { onSearchFocus?: () => void }) {
  const stops = useStore((s) => s.trip.stops);
  const tripId = useStore((s) => s.trip.id);
  const mapPick = useStore((s) => s.mapPick);
  const [paste, setPaste] = useState<string | null>(null);
  const { setMapPick, setAllModes, suggestMusic, returnHome, toast } = useStore.getState();
  const legs = stops.slice(0, -1);
  const all: Mode | null = legs.length && legs.every((s) => s.modeToNext === legs[0].modeToNext) ? legs[0].modeToNext : null;
  const first = stops[0];
  const last = stops.at(-1);
  const away = stops.length > 1 && first && last && (first.lng !== last.lng || first.lat !== last.lat);

  useEffect(() => { void refreshUserTracks(); }, []);

  const suggest = () => {
    const n = suggestMusic();
    toast(n ? `Music added to ${plural(n, 'stop')}` : 'This trip already has music',
      n ? { action: { label: 'Undo', run: () => useStore.getState().undo() } } : undefined);
  };

  return (
    <div className="trip">
      <div className="trip-top">
        <PlaceSearch onPasteList={setPaste} onFocus={onSearchFocus} />
        <div className="trip-ways">
          <button aria-pressed={mapPick} onClick={() => setMapPick(!mapPick)}><MapPin {...ICON} size={16} />Pick on map</button>
          <button onClick={() => setPaste('')}><ClipboardList {...ICON} size={16} />Paste a list</button>
        </div>
      </div>
      {stops.length > 0 && (
        <div className="trip-head">
          <span>{plural(stops.length, 'stop')}</span>
          {legs.length > 0 && (
            <div className="bulk">
              <span>All</span>
              <Segmented className="seg-mode" label="All routes" value={all} onChange={setAllModes}
                options={[{ value: 'flight', label: <ModeIcon mode="flight" />, title: 'All by plane' }, { value: 'car', label: <ModeIcon mode="car" />, title: 'All by car' }]} />
            </div>
          )}
          <button className="btn btn-small" onClick={suggest}><Music {...ICON} size={15} />Suggest music</button>
        </div>
      )}
      <div className="scroll">
        {stops.length === 0 && (
          <div className="trip-empty">
            <p>Type a place, press Enter, then type the next one. Add as many stops as you like.</p>
            <button className="btn" onClick={() => useStore.getState().loadSample(sampleTrip())}>See a sample trip</button>
          </div>
        )}
        <StopList key={tripId} />
        {away && (
          <button className="home" onClick={returnHome}><CornerUpLeft {...ICON} size={16} /><span>Return to start: {first.name}</span></button>
        )}
      </div>
      {paste !== null && <PasteDialog initial={paste} onClose={() => setPaste(null)} />}
    </div>
  );
}
