import { Platform } from 'react-native';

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
// Shadows on both platforms: iOS keeps its layer shadow; Android (shadow* props do nothing there)
// gets the same shadow as boxShadow. y = vertical offset.
const rgba = (c: string, a: number) => {
  let h = c.replace('#', '');
  if (h.length === 3) h = h.split('').map((x) => x + x).join('');
  const n = parseInt(h.slice(0, 6), 16);
  return Number.isFinite(n) ? `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})` : `rgba(0, 0, 0, ${a})`;
};
export function sh(color: string, opacity: number, radius: number, y = 0): object {
  if (Platform.OS === 'android') return opacity > 0 ? { boxShadow: `0px ${y}px ${radius}px ${rgba(color, opacity)}` } : {};
  return { shadowColor: color, shadowOpacity: opacity, shadowRadius: radius, shadowOffset: { width: 0, height: y } };
}
export const fmt = (s: number) => `${Math.floor((s || 0) / 60)}:${String(Math.floor((s || 0) % 60)).padStart(2, '0')}`;
