// History rows as songs and artists, the same way for Dripped and Music DNA (they used to count differently).
import { unpack } from './genres';

export type Listen = { id: string; title: string; subtitle: string; thumb: string; sec: number; at: number; qualified: boolean; dur?: number };

/** Not a name: nothing, or YouTube's type label that older versions saved as the artist ("Utwór"). */
export const noArtist = (s?: string) => !s?.trim() || /^(utwór|teledysk|film|album|singiel|ep|playlista|wykonawca|podcast|odcinek|song|video|single|playlist|artist|episode)$/i.test(s.trim());

/** The first credited artist: "Utwór • A, B" and "A - Topic" are both A. */
export const mainArtist = (subtitle: string) =>
  (subtitle || '').replace(/^\s*(utwór|teledysk|film|song|video)\s*[•·]\s*/i, '').split(/\s*[,•·]\s*/)[0].replace(/\s+-\s+topic$/i, '').trim();

const plain = (s: string) => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/ł/g, 'l').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** One key for a song and its clip. Remixes, live and slowed versions stay songs of their own. */
export function songKey(x: { id: string; title: string; subtitle: string }) {
  const artist = plain(mainArtist(x.subtitle));
  let title = plain((x.title || '').replace(/[([][^)\]]*\b(official|oficjalny|lyrics?|tekst|audio|visuali[sz]er|teledysk|clip officiel|hd|4k)\b[^)\]]*[)\]]/gi, ''));
  if (artist && title.startsWith(artist + ' ')) title = title.slice(artist.length + 1);
  return title && artist ? `${title}|${artist}` : x.id;
}

/** Rows in order, with one listening that was saved in pieces put together again. Until 25.12.2026 anything that
 *  touched the queue while the app was in the background cut the song in two: neither half may have had 30 s. */
export function listens<T extends Listen>(rows: readonly T[]): T[] {
  const names = new Map<string, string>(), out: T[] = [];
  for (const r of rows) if (r?.id && !noArtist(r.subtitle)) names.set(r.id, r.subtitle);
  const named = (r: T) => (noArtist(r.subtitle) ? { ...r, subtitle: names.get(r.id) || '' } : r);
  // Rows of fan uploads: the artist is in the title.
  const ok = rows.filter((r) => r?.id && Number.isFinite(r.at) && Number.isFinite(r.sec) && r.sec >= 1).sort((a, b) => a.at - b.at).map(named).map((r) => { const u = unpack({ title: r.title, artist: r.subtitle }); return u.title === r.title ? r : { ...r, title: u.title, subtitle: u.artist }; });
  for (const r of ok) {
    const p = out[out.length - 1], gap = p ? (r.at - p.at) / 1000 - p.sec : 0;
    if (p && p.id === r.id && gap > -5 && gap < 15 && p.sec < (p.dur ? p.dur * .6 : 90)) {
      const sec = p.sec + r.sec;
      out[out.length - 1] = { ...p, sec, qualified: sec >= 30, subtitle: p.subtitle || r.subtitle };
    } else out.push(r);
  }
  return out;
}

/** Days in a row with music. Today counts when there was any; until then the row up to yesterday still stands. */
export function streakOf(rows: readonly Listen[], now = Date.now()) {
  const days = new Set(rows.filter((x) => x.qualified).map((x) => new Date(x.at).toDateString()));
  const d = new Date(now);
  if (!days.has(d.toDateString())) d.setDate(d.getDate() - 1);
  let n = 0;
  for (; days.has(d.toDateString()); d.setDate(d.getDate() - 1)) n++;
  return n;
}
