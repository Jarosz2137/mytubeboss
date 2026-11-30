// Boss base colors (styles.css :root); color beyond these comes from the covers.
export const C = {
  bg: '#0a0a0c',
  card: '#151518',
  card2: '#1f1f24',
  line: '#26262c',
  text: '#f5f5f7',
  sub: '#a1a1aa',
  dim: '#6b6b75',
  accent: '#ff2d55',
  c1: '#ff5e8a',
  c2: '#b44dff',
};
export const fmt = (s: number) => `${Math.floor((s || 0) / 60)}:${String(Math.floor((s || 0) % 60)).padStart(2, '0')}`;
