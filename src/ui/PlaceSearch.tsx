import { useEffect, useId, useRef, useState } from 'react';
import { CornerDownLeft, LoaderCircle, Search, X } from 'lucide-react';
import { searchDeep, searchLocal, searchPlaces } from '../data/places.ts';
import { point, useStore } from '../store/store.ts';
import type { Place } from '../types.ts';
import { Flag, ICON } from './kit.tsx';

type Status = 'idle' | 'loading' | 'done' | 'deep' | 'deep-done' | 'failed';

export function PlaceSearch({ onPasteList, onFocus }: { onPasteList: (text: string) => void; onFocus?: () => void }) {
  const [q, setQ] = useState('');
  const [results, setResults] = useState<Place[]>([]);
  const [status, setStatus] = useState<Status>('idle');
  const [active, setActive] = useState(0);
  const [open, setOpen] = useState(false);
  const insertAt = useStore((s) => s.insertAt);
  const stops = useStore((s) => s.trip.stops);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const ctl = useRef<AbortController>(undefined);
  const enterPending = useRef(false);
  const id = useId();
  const query = q.trim();
  const inserting = insertAt !== null && insertAt > 0 && insertAt < stops.length;

  const choose = (p: Place | undefined) => {
    if (!p) return;
    useStore.getState().addPlaces([p]);
    setQ('');
    setResults([]);
    setStatus('idle');
    setOpen(false);
    input.current?.focus();
  };

  const deep = async () => {
    ctl.current?.abort();
    const c = (ctl.current = new AbortController());
    setStatus('deep');
    try {
      const r = await searchDeep(query, c.signal);
      if (c.signal.aborted) return;
      setResults(r);
      setActive(0);
      setStatus('deep-done');
    } catch { if (!c.signal.aborted) setStatus('failed'); }
  };

  useEffect(() => {
    ctl.current?.abort();
    enterPending.current = false;
    if (!query) { setResults([]); setStatus('idle'); return; }
    const c = (ctl.current = new AbortController());
    setStatus('loading');
    // The built-in city list answers at once; the network fills in the rest.
    searchLocal(query).then((r) => { if (!c.signal.aborted) { setResults(r); setActive(0); } }).catch(() => {});
    const timer = setTimeout(async () => {
      const all = useStore.getState();
      const near = all.trip.stops[(all.insertAt ?? all.trip.stops.length) - 1];
      try {
        const r = await searchPlaces(query, { near: near && point(near), signal: c.signal });
        if (c.signal.aborted) return;
        // Enter pressed before the answer came back: take the best match straight away.
        if (enterPending.current && r.length) { choose(r[0]); return; }
        setResults(r);
        setActive((a) => Math.min(a, Math.max(0, r.length - 1)));
        setStatus('done');
      } catch { if (!c.signal.aborted) setStatus('failed'); }
    }, 180);
    return () => { clearTimeout(timer); c.abort(); };
  }, [query]);

  useEffect(() => { if (insertAt !== null) input.current?.focus(); }, [insertAt]);
  useEffect(() => { list.current?.children[active]?.scrollIntoView({ block: 'nearest' }); }, [active]);

  const key = (e: React.KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return; // Vietnamese input methods
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setOpen(true);
      if (results.length) setActive((active + (e.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length);
    } else if (e.key === 'Enter' && query) {
      e.preventDefault();
      setOpen(true);
      if (results.length) choose(results[active]);
      else if (status === 'loading') enterPending.current = true;
      else if (status === 'done' || status === 'failed') void deep();
    } else if (e.key === 'Escape') {
      if (q) setQ('');
      else if (insertAt !== null) useStore.getState().setInsertAt(null);
      else input.current?.blur();
      setOpen(false);
    }
  };

  const busy = status === 'loading' || status === 'deep';
  const showList = open && query !== '';
  const waiting = busy && results.length === 0;

  return (
    <div className="search" data-insert={inserting || undefined}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}>
      {inserting && (
        <div className="search-where">
          <span>Insert between</span><b>{stops[insertAt - 1].name}</b><span>and</span><b>{stops[insertAt].name}</b>
          <button aria-label="Cancel insert, add at the end" title="Cancel insert" onClick={() => useStore.getState().setInsertAt(null)}><X {...ICON} size={16} /></button>
        </div>
      )}
      <div className="search-box">
        <Search {...ICON} />
        <input ref={input} value={q} autoFocus={matchMedia('(pointer: fine)').matches} role="combobox" aria-expanded={showList} aria-controls={id}
          aria-autocomplete="list" aria-activedescendant={showList && results[active] ? `${id}-${active}` : undefined}
          aria-label="Search for a place to add" placeholder={stops.length ? 'Add the next place' : 'City, airport or landmark'}
          enterKeyHint="done" autoComplete="off" autoCorrect="off" spellCheck={false}
          onChange={(e) => { setQ(e.target.value); setOpen(true); }}
          onFocus={() => { setOpen(true); onFocus?.(); }} onKeyDown={key}
          onPaste={(e) => {
            const text = e.clipboardData.getData('text');
            if (text.trim().split(/\r?\n/).filter((l) => l.trim()).length > 1) { e.preventDefault(); onPasteList(text); }
          }} />
        {busy ? <LoaderCircle {...ICON} className="spin" />
          : q && <button aria-label="Clear search" onClick={() => { setQ(''); input.current?.focus(); }}><X {...ICON} size={16} /></button>}
      </div>
      {showList && (
        <div className="results">
          {results.length > 0 && (
            <ul ref={list} id={id} role="listbox" aria-label="Results">
              {results.map((p, i) => (
                <li key={`${p.lng},${p.lat},${i}`} id={`${id}-${i}`} role="option" aria-selected={i === active}
                  onPointerMove={() => setActive(i)} onPointerDown={(e) => e.preventDefault()} onClick={() => choose(p)}>
                  <span className="flag-slot"><Flag iso={p.country} /></span>
                  <span className="two"><b>{p.name}</b>{p.detail && <small>{p.detail}</small>}</span>
                  {i === active && <CornerDownLeft {...ICON} size={16} />}
                </li>
              ))}
            </ul>
          )}
          <div className="results-note" role="status">
            {waiting && (status === 'deep' ? 'Searching further…' : 'Searching…')}
            {!waiting && results.length === 0 && (status === 'done' || status === 'failed') && (
              <>
                <span>{status === 'failed' ? 'Can’t connect. Check your network and try again.' : `No match for “${query}” yet.`}</span>
                <button className="link" onPointerDown={(e) => e.preventDefault()} onClick={deep}>{status === 'failed' ? 'Try again' : 'Search further'}</button>
              </>
            )}
            {results.length > 0 && (status === 'done' || status === 'deep') && (
              <button className="link" disabled={status === 'deep'} onPointerDown={(e) => e.preventDefault()} onClick={deep}>{status === 'deep' ? 'Searching further…' : 'Not listed? Search further'}</button>
            )}
            {status === 'deep-done' && results.length === 0 && 'No such place. Try another name, or pick it on the map.'}
          </div>
        </div>
      )}
    </div>
  );
}
