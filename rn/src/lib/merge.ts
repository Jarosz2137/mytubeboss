// Putting a backup back: nothing on the phone is lost, only what is missing comes in.
type Row = { id: string; session?: string; at?: number };
const list = <T,>(v: unknown, ok: (x: any) => boolean): T[] => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object' && ok(x)) : []);
const map = (v: unknown): Record<string, any> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, any>) : {});
const track = (x: any) => typeof x.id === 'string' && typeof x.title === 'string';

export type Backup = { app: 'dripring'; v: 1; at: number; data: Record<string, unknown> };
export function readBackup(text: string): Backup {
  let b: any;
  try { b = JSON.parse(text); } catch { throw new Error('To nie jest plik kopii Dripringa.'); }
  if (b?.app !== 'dripring' || !b.data || typeof b.data !== 'object') throw new Error('To nie jest plik kopii Dripringa.');
  if (b.v > 1) throw new Error('Kopia jest z nowszej wersji apki. Zaktualizuj Dripring i spróbuj jeszcze raz.');
  return b;
}
/** The document `name` after the restore; `added` counts what came from the file. */
export function merge(name: string, mine: any, theirs: unknown): { value: any; added: number } {
  if (name === 'history_v2.json') {
    const have = new Set((mine as Row[]).map((r) => r.session));
    const add = list<Row>(theirs, (r) => typeof r.id === 'string' && typeof r.session === 'string' && Number.isFinite(r.at) && Number.isFinite(r.sec)).filter((r) => !have.has(r.session) && have.add(r.session));
    return { value: [...mine, ...add].sort((a, b) => a.at - b.at).slice(-20000), added: add.length };
  }
  if (name === 'local_playlists.json') {
    let added = 0;
    const out = [...mine];
    for (const l of list<any>(theirs, (x) => track(x) && Array.isArray(x.tracks))) {
      const tracks = list<any>(l.tracks, track), i = out.findIndex((x) => x.id === l.id);
      if (i < 0) { out.push({ ...l, tracks }); added++; continue; }
      const extra = tracks.filter((t) => !out[i].tracks.some((x: any) => x.id === t.id));
      if (extra.length) { out[i] = { ...out[i], tracks: [...out[i].tracks, ...extra] }; added++; }
    }
    return { value: out, added };
  }
  if (name === 'pins.json') {
    const add = list<any>(theirs, track).filter((t) => !mine.some((x: any) => x.id === t.id));
    return { value: [...mine, ...add].slice(0, 24), added: add.length };
  }
  const t = map(theirs), add = Object.keys(t).filter((k) => !(k in mine));
  return { value: { ...t, ...mine }, added: add.length };
}
