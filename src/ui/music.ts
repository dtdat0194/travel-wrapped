import { create } from 'zustand';
import { TRACKS } from '../audio/library.ts';
import { listUserTracks, type UserTrack } from '../audio/userTracks.ts';
import type { Stop } from '../types.ts';

export const USER_COLOR = '#5B646B';
export const useUserTracks = create<{ tracks: UserTrack[]; loaded: boolean }>()(() => ({ tracks: [], loaded: false }));
export const refreshUserTracks = () =>
  listUserTracks().then((tracks) => useUserTracks.setState({ tracks, loaded: true })).catch(() => useUserTracks.setState({ loaded: true }));

export function useTrack(id: string | undefined) {
  const user = useUserTracks();
  if (!id) return null;
  const lib = TRACKS.find((t) => t.id === id);
  if (lib) return { name: lib.name, color: lib.color, missing: false };
  const own = user.tracks.find((t) => t.id === id);
  return { name: own?.name ?? (user.loaded ? 'Thiếu tệp nhạc' : 'Nhạc của bạn'), color: USER_COLOR, missing: !own && user.loaded };
}
export const trackColor = (id: string) => TRACKS.find((t) => t.id === id)?.color ?? USER_COLOR;

/** For every stop: the track heard when arriving there (its own or one carried over). */
export function musicSpans(stops: Stop[]): (string | undefined)[] {
  let current: string | undefined;
  return stops.map((s) => (current = s.music ?? current));
}
