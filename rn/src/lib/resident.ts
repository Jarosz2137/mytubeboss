// Residents: artists with a sign of their own in the app. What is known about one comes in a file: the name, `look` (a 3D
// figure as shader code, for phones strong enough) and a flat mask with its spikes for the rest.
export type Resident = { name: string; image?: string; look?: string; spikes?: number[][]; reach?: number[][] };
export const nameKey = (s: string) => s.normalize('NFKC').toLowerCase().replace(/ - topic$/, '').trim();
const split = (artist: string) => artist.split(/\s*(?:,|&|·|•|\boraz\b|\bfeat\.?|\bft\.?)\s*/i).map(nameKey).filter(Boolean);
/** The resident among the artists of a song, or null. */
export function residentIn(artist: string | undefined, all: Resident[]): Resident | null {
  if (!artist || !all.length) return null;
  const names = [nameKey(artist), ...split(artist)];
  return all.find((r) => names.includes(nameKey(r.name))) || null;
}
const numbers = (v: unknown, rows: number, cols: number) => Array.isArray(v) && v.length === rows && v.every((r) => Array.isArray(r) && r.length === cols && r.every(Number.isFinite));
export function readResident(text: string): Resident {
  let r: any;
  try { r = JSON.parse(text); } catch { throw new Error('To nie jest plik residenta.'); }
  if (r?.app !== 'dripring-resident' || typeof r.name !== 'string' || !r.name.trim()) throw new Error('To nie jest plik residenta.');
  if (r.v > 1) throw new Error('Plik jest z nowszej wersji apki. Zaktualizuj Dripring i spróbuj jeszcze raz.');
  const mask = typeof r.image === 'string' && r.image.length < 3e6 && numbers(r.spikes, 5, 4) && numbers(r.reach, 5, 2);
  const look = typeof r.look === 'string' && r.look.length < 20000 && r.look.includes('float3 figure(') ? { look: r.look } : {};
  return { name: r.name.trim(), ...look, ...(mask ? { image: r.image, spikes: r.spikes, reach: r.reach } : {}) };
}
