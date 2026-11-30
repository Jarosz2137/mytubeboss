export type DNATrack = { id: string; title: string; subtitle: string; thumb: string; plays: number; sec: number };
export function buildMusicDNA(rows: unknown[], days?: number, now?: number): {
  total: number; plays: number; unique: number; artistCount: number; days: number; repeat: number; variety: number; night: number;
  peak: number; hours: number[]; title: string; ranked: DNATrack[]; artists: { name: string; sec: number; share: number }[];
};
