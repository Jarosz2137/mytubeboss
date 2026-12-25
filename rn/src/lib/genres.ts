// The genre stations and how genres are learned: YouTube Music gives no genre with a song, but its playlists are named
// after them. Whoever appears on a genre's playlists plays that genre, most of all where they appear most.
export type Station = { id: string; name: string; about: string; ask: string[]; c: [string, string];
  /** Playlists taken as they are, before anything searched for. */
  lists?: string[];
  /** Only playlists and songs whose title says so: where a search brings too much else. */
  only?: RegExp };
export const MINE = 'moje';
export const STATIONS: Station[] = [
  { id: MINE, name: 'Moje radio', about: 'Twoja muzyka i trochę nowości', ask: [], c: ['#ff3b5c', '#5a1030'] },
  { id: 'inicjald', name: 'Inicjał D', about: 'Polski eurobeat, ręczny na zakręcie', ask: ['inicjał d', 'polski eurobeat inicjał d'], c: ['#ff7a00', '#7e0719'],
    lists: ['VLPLqQskcPgsYH7tuafo9ShmbZxw4lkD47wB'], only: /inicja[lł]\s*d|polski\s+(eurobeat|eurodance|power\s*dance)/i },
  { id: 'phonk', name: 'Phonk', about: 'Drift, funk i cowbell', ask: ['phonk', 'brazilian phonk'], c: ['#8a2be2', '#1a0533'] },
  { id: 'hardbass', name: 'Hardbass', about: 'Dres, przysiad, 150 BPM', ask: ['hardbass', 'hardstyle'], c: ['#ff5a00', '#3a0d00'] },
  { id: 'plrap', name: 'Polski rap', about: 'Stara i nowa szkoła', ask: ['polski rap', 'polski trap'], c: ['#e8e8ee', '#5b1220'] },
  { id: 'usrap', name: 'Rap USA', about: 'Trap, drill i klasyka', ask: ['trap rap', 'hip hop hits'], c: ['#d4a017', '#2b1d00'] },
  { id: 'techno', name: 'Techno', about: 'Ciemna sala, prosta stopa', ask: ['techno', 'hard techno'], c: ['#6f7b8a', '#0b0e12'] },
  { id: 'house', name: 'House', about: 'Bas i ręce w górze', ask: ['house music', 'tech house'], c: ['#00b8a9', '#04302d'] },
  { id: 'dnb', name: 'Drum & Bass', about: '174 BPM i połamany bit', ask: ['drum and bass', 'liquid drum and bass'], c: ['#2f6bff', '#07163d'] },
  { id: 'eurodance', name: 'Eurodance', about: 'Lata 90., szyba w dół', ask: ['eurodance 90s', '90s dance hits'], c: ['#ff4fd8', '#2a0a5e'] },
  { id: 'slowed', name: 'Slowed', about: 'Nocna jazda, pogłos', ask: ['slowed reverb', 'slowed songs'], c: ['#4b3f8f', '#0a0820'] },
  { id: 'synthwave', name: 'Synthwave', about: 'Neony i pusta autostrada', ask: ['synthwave', 'retrowave'], c: ['#ff2e97', '#12063a'] },
  { id: 'rock', name: 'Rock i metal', about: 'Gitary, bez litości', ask: ['rock classics', 'metal hits'], c: ['#b3261e', '#140303'] },
  { id: 'discopolo', name: 'Disco polo', about: 'Wesele o drugiej w nocy', ask: ['disco polo', 'disco polo hity'], c: ['#ffd000', '#c2185b'] },
];
export const stationOf = (x: string) => STATIONS.find((s) => s.id === x || s.name === x);

/** Fan uploads carry the artist in the title: "Viper / Kochaj mnie mix (Inicjał D)" by one channel for all. */
export function unpack<T extends { title: string; artist: string }>(t: T): T {
  if (!/\(\s*inicja[lł]\s*d\s*\)/i.test(t.title)) return t;
  const m = t.title.replace(/\s*\(\s*inicja[lł]\s*d\s*\).*$/i, '').match(/^(.+?)\s*(?:\/{1,2}|\s[-–]\s)\s*(.+)$/);
  if (!m) return t;
  const song = m[2].replace(/\s+(speed\s*up|mix)\s*$/i, '').trim();
  return song ? { ...t, artist: m[1].trim(), title: `${song} (Inicjał D)` } : t;
}

/** A song for the air: not an hour-long mix, not a snippet. */
export const airs = (t: { title: string; durationSec?: number }) =>
  !(t.durationSec && (t.durationSec < 60 || t.durationSec > 480)) && !/\b(full album|megamix|(best|top)\b.*\bmix|mix 20\d\d|playlist)\b/i.test(t.title)
  && !(!t.durationSec && /\b\d+\s*(hours?|h|godzin\w*)\b/i.test(t.title)); // "24 Hours" may well be a song: only when the length is unknown

// Titles that say it themselves. Order matters: a slowed phonk is phonk.
const SAYS: [string, RegExp][] = [
  ['inicjald', /inicja[lł]\s*d|polski\s+eurobeat/i],
  ['phonk', /\b(phonk|montagem|automotivo|mtg|funk)\b/i],
  ['hardbass', /\b(hard\s?bass|hardstyle|rawstyle)\b/i],
  ['techno', /\btechno\b/i],
  ['dnb', /\b(drum\s*(and|&|n)\s*bass|dnb|d&b)\b/i],
  ['synthwave', /\b(synthwave|retrowave|outrun)\b/i],
  ['eurodance', /\beuro(dance|beat)\b/i],
];
export const saidIn = (title: string): string | null => SAYS.find(([, r]) => r.test(title || ''))?.[0] || null;
export const slowedIn = (title: string) => /\b(slowed|reverb)\b/i.test(title || '');

/** A genre from what stands next to a song: enough votes, and clearly more than for anything else. */
export function vote(near: readonly (string | null)[]): string | null {
  const n = new Map<string, number>();
  for (const g of near) if (g) n.set(g, (n.get(g) || 0) + 1);
  const s = [...n].sort((a, b) => b[1] - a[1]);
  return s.length && s[0][1] >= 3 && s[0][1] >= (s[1]?.[1] || 0) * 1.5 ? s[0][0] : null;
}

/** artist -> genre, from how often each appears in every genre's pool (as a share of the pool: big ones don't win by size). */
export function learn(pools: Record<string, readonly string[]>): Record<string, string> {
  const best = new Map<string, { id: string; v: number; next: number }>();
  for (const [id, artists] of Object.entries(pools)) {
    const n = new Map<string, number>();
    for (const a of artists) if (a) n.set(a, (n.get(a) || 0) + 1);
    for (const [a, k] of n) {
      const v = k / artists.length, b = best.get(a);
      if (!b) best.set(a, { id, v, next: 0 });
      else if (v > b.v) best.set(a, { id, v, next: b.v });
      else b.next = Math.max(b.next, v);
    }
  }
  const out: Record<string, string> = {};
  for (const [a, b] of best) if (b.v > b.next * 1.2) out[a] = b.id; // as much here as there: no telling
  return out;
}
