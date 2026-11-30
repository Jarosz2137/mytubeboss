// Dripring look: dark frame, color comes from the music (covers), one pink accent for active things.
export const C = {
  bg: '#0b0a10',
  card: '#17151f',
  line: '#2a2635',
  text: '#fff6e8',
  sub: '#a9a2b9',
  accent: '#ff2e88',
};
export const fmt = (s: number) => `${Math.floor((s || 0) / 60)}:${String(Math.floor((s || 0) % 60)).padStart(2, '0')}`;
