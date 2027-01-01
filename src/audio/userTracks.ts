import { createStore, del, get, set, update, type UseStore } from 'idb-keyval';

export interface UserTrack { id: `user:${string}`; name: string; duration: number }

export const MAX_TRACK_BYTES = 30 * 1024 * 1024;

const INDEX = 'index';
let store: UseStore | undefined;
const db = () => (store ??= createStore('tripwrap-audio', 'tracks'));

export function trackNameFromFile(filename: string): string {
  return filename.replace(/\.[^./\\]+$/, '').replace(/_+/g, ' ').trim() || 'Bài nhạc của bạn';
}

/** Returns a Vietnamese message when the file cannot be accepted, otherwise null. */
export function checkTrackFile(file: { name: string; type: string; size: number }): string | null {
  // Some phones report an empty or video/mp4 type for m4a files, so the extension counts too.
  if (!file.type.startsWith('audio/') && !/\.(mp3|m4a|aac|wav|ogg|oga|opus|flac)$/i.test(file.name)) {
    return 'Tệp này không phải nhạc. Hãy chọn tệp mp3, m4a, wav hoặc ogg.';
  }
  if (file.size === 0) return 'Tệp này trống. Hãy chọn tệp khác.';
  if (file.size > MAX_TRACK_BYTES) return 'Tệp nặng hơn 30 MB. Hãy chọn tệp nhỏ hơn hoặc cắt ngắn bài nhạc.';
  return null;
}

/** Validates, stores (only in this browser) and returns the track. Throws Error with a Vietnamese message. */
export async function addUserTrack(file: File): Promise<UserTrack> {
  const problem = checkTrackFile(file);
  if (problem) throw new Error(problem);
  const bytes = await file.arrayBuffer();
  let duration: number;
  try {
    // A low rate keeps memory small: this decode only checks the file and measures it.
    const buf = await new OfflineAudioContext(1, 1, 8000).decodeAudioData(bytes.slice(0));
    duration = buf.duration;
    if (!(duration > 0.2)) throw new Error('too short');
  } catch {
    throw new Error('Trình duyệt không đọc được tệp này. Hãy thử lại với tệp mp3.');
  }
  const track: UserTrack = { id: `user:${uuid()}`, name: trackNameFromFile(file.name), duration };
  try {
    await set(track.id, bytes, db());
    await update<UserTrack[]>(INDEX, (l) => [...(l ?? []), track], db());
  } catch {
    await del(track.id, db()).catch(() => undefined);
    throw new Error('Không lưu được bài nhạc vì trình duyệt hết chỗ. Hãy xóa bớt nhạc đã thêm rồi thử lại.');
  }
  return track;
}

export async function listUserTracks(): Promise<UserTrack[]> {
  try {
    return (await get<UserTrack[]>(INDEX, db())) ?? [];
  } catch (e) {
    console.warn('[audio] cannot read saved tracks', e); // private mode without IndexedDB
    return [];
  }
}

export async function removeUserTrack(id: string): Promise<void> {
  await update<UserTrack[]>(INDEX, (l) => (l ?? []).filter((t) => t.id !== id), db());
  await del(id, db());
}

/** Encoded bytes of a stored track, undefined when it is gone. */
export const readUserTrack = (id: string): Promise<ArrayBuffer | undefined> => get<ArrayBuffer>(id, db());

function uuid(): string {
  // randomUUID needs a secure context; fall back so http previews on a LAN still work.
  return crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
}
