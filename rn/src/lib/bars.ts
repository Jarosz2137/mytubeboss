// Black bars around a picture inside a frame: a square cover uploaded as a 16:9 clip has them at the sides.
export type Rect = { x: number; y: number; w: number; h: number }; // fractions of the frame
const DARK = 24, FEW = .02, EVEN = .04, LEAST = .3;
/** What is left without the bars. Only a pair of bars counts (left and right, top and bottom, about the same),
 *  so a dark sky or one dark side of a photo stays. `px` is RGBA. */
export function withoutBars(px: ArrayLike<number>, w: number, h: number): Rect {
  const lit = (x: number, y: number) => { const i = (y * w + x) * 4; return Math.max(px[i], px[i + 1], px[i + 2]) > DARK; };
  const black = (n: number, at: (k: number) => boolean) => { let c = 0; for (let k = 0; k < n; k++) if (at(k)) c++; return c <= n * FEW; };
  // One more line than what is all black goes too: the edge itself is half black.
  const pair = (n: number, line: (i: number) => boolean): [number, number] => {
    let a = 0, b = 0;
    while (a < n && line(a)) a++;
    if (a === n) return [0, n];
    while (line(n - 1 - b)) b++;
    if (!a || !b || Math.abs(a - b) > Math.max(1.5, n * EVEN) || n - a - b - 2 < n * LEAST) return [0, n];
    return [a + 1, n - b - 1];
  };
  const [x0, x1] = pair(w, (x) => black(h, (y) => lit(x, y)));
  const [y0, y1] = pair(h, (y) => black(x1 - x0, (k) => lit(x0 + k, y)));
  return { x: x0 / w, y: y0 / h, w: (x1 - x0) / w, h: (y1 - y0) / h };
}
