import { useEffect, useRef, useState } from 'react';
import { TriangleAlert, X } from 'lucide-react';
import { parsePlaceList, searchDeep, searchPlaces } from '../data/places.ts';
import { useStore } from '../store/store.ts';
import { validDate } from '../store/validate.ts';
import type { Mode, Place } from '../types.ts';
import { plural, shortDate } from './format.ts';
import { Dialog, Flag, ICON, ModeIcon } from './kit.tsx';

interface Row { id: number; query: string; mode?: Mode; date?: string; options?: Place[]; pick: number }

export function PasteDialog({ initial, onClose }: { initial: string; onClose: () => void }) {
  const [text, setText] = useState(initial);
  const [rows, setRows] = useState<Row[] | null>(null);
  const run = useRef<AbortController>(undefined);
  const nextId = useRef(0);
  const patch = (id: number, p: Partial<Row>) => setRows((r) => r?.map((x) => (x.id === id ? { ...x, ...p } : x)) ?? null);

  const lookup = async (row: Row, signal: AbortSignal) => {
    let options: Place[] = [];
    try { options = await searchPlaces(row.query, { signal }); } catch { /* treated as not found */ }
    if (!signal.aborted) patch(row.id, { options, pick: 0 });
    return options.length > 0;
  };

  const resolve = async (source: string) => {
    run.current?.abort();
    const { signal } = (run.current = new AbortController());
    const list: Row[] = parsePlaceList(source, useStore.getState().trip.year).map((p) => ({ ...p, id: nextId.current++, pick: 0 }));
    if (!list.length) return;
    setRows(list);
    const missing: Row[] = [];
    let i = 0;
    await Promise.all(Array.from({ length: 3 }, async () => {
      while (i < list.length && !signal.aborted) { const row = list[i++]; if (!(await lookup(row, signal))) missing.push(row); }
    }));
    // The thorough search allows one request a second, so it only runs for what is left.
    for (const row of missing) {
      if (signal.aborted) return;
      patch(row.id, { options: undefined });
      const options = await searchDeep(row.query, signal).catch(() => []);
      if (signal.aborted) return;
      patch(row.id, { options });
    }
  };

  useEffect(() => {
    if (initial.trim()) void resolve(initial);
    return () => run.current?.abort();
  }, []);

  const done = rows?.filter((r) => r.options).length ?? 0;
  const found = rows?.filter((r) => r.options?.length) ?? [];
  const lost = rows?.filter((r) => r.options && !r.options.length).length ?? 0;
  const busy = rows !== null && done < rows.length;

  const add = () => {
    useStore.getState().addPlaces(found.map((r) => ({ ...r.options![r.pick], mode: r.mode, date: validDate(r.date) })));
    onClose();
  };

  return (
    <Dialog title="Paste a list" onClose={onClose} className="dialog-paste" footer={rows ? (
      <>
        <button className="btn" onClick={() => { run.current?.abort(); setRows(null); }}>Edit list</button>
        <button className="btn btn-primary" disabled={busy || !found.length} onClick={add}>{busy ? `Searching ${done}/${rows.length}` : `Add ${plural(found.length, 'stop')}`}</button>
      </>
    ) : (
      <button className="btn btn-primary" disabled={!text.trim()} onClick={() => resolve(text)}>Find these places</button>
    )}>
      {!rows ? (
        <>
          <p className="hint" id="paste-hint">One place per line, in the order you went. You can add a date (2026-03-12 or day/month) and whether you left by flight or car.</p>
          <textarea value={text} onChange={(e) => setText(e.target.value)} autoFocus rows={10} aria-label="List of places" aria-describedby="paste-hint"
            placeholder={'Hanoi, 2026-03-12, flight\nDa Nang, 2026-03-15, car\nHoi An'} />
        </>
      ) : (
        <>
          <div className="bar" role="progressbar" aria-valuemin={0} aria-valuemax={rows.length} aria-valuenow={done} aria-label="Finding places">
            <i style={{ transform: `scaleX(${done / rows.length})` }} />
          </div>
          {lost > 0 && !busy && <p className="notice"><TriangleAlert {...ICON} size={16} />{plural(lost, 'line')} not found. Edit the name and press Enter, or leave it out.</p>}
          <ol className="paste-rows">
            {rows.map((r, i) => {
              const p = r.options?.[r.pick];
              return (
                <li key={r.id} data-lost={(r.options && !p) || undefined}>
                  <span className="num">{i + 1}</span>
                  <span className="flag-slot">{p && <Flag iso={p.country} />}</span>
                  {!r.options ? <span className="two"><b>{r.query}</b><small>Searching…</small></span>
                    : p ? (
                      <span className="two">
                        {r.options.length > 1 ? (
                          <select value={r.pick} aria-label={`Results for ${r.query}`} onChange={(e) => patch(r.id, { pick: Number(e.target.value) })}>
                            {r.options.map((o, k) => <option key={k} value={k}>{o.detail ? `${o.name}, ${o.detail}` : o.name}</option>)}
                          </select>
                        ) : <b>{p.name}</b>}
                        <small>{[r.options.length > 1 ? `You typed: ${r.query}` : p.detail, r.date && validDate(r.date) && shortDate(r.date)].filter(Boolean).join(' · ')}</small>
                      </span>
                    ) : (
                      <input defaultValue={r.query} aria-label={`Edit name on line ${i + 1}`} onKeyDown={(e) => {
                        const query = e.currentTarget.value.trim();
                        if (e.key !== 'Enter' || !query) return;
                        e.preventDefault();
                        const row = { ...r, query, options: undefined };
                        patch(r.id, row);
                        void lookup(row, run.current!.signal);
                      }} />
                    )}
                  {r.mode && <ModeIcon mode={r.mode} />}
                  <button className="btn-icon" aria-label={`Remove line ${r.query}`} onClick={() => setRows(rows.filter((x) => x.id !== r.id))}><X {...ICON} size={16} /></button>
                </li>
              );
            })}
          </ol>
        </>
      )}
    </Dialog>
  );
}
