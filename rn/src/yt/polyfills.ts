// What youtubei.js expects from a browser and Hermes does not have (all plain JS, no native code).
import 'react-native-url-polyfill/auto';

const g = globalThis as any;
if (!g.crypto) g.crypto = {};
if (!g.crypto.getRandomValues) {
  g.crypto.getRandomValues = (a: Uint8Array) => { for (let i = 0; i < a.length; i++) a[i] = (Math.random() * 256) | 0; return a; };
}
if (!g.crypto.randomUUID) {
  g.crypto.randomUUID = () => '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c: string) =>
    (Number(c) ^ (g.crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (Number(c) / 4)))).toString(16));
}
if (!g.TextDecoder) {
  // UTF-8 only, which is all youtubei.js decodes.
  g.TextDecoder = class {
    decode(input?: ArrayBuffer | ArrayBufferView) {
      if (!input) return '';
      const b = input instanceof ArrayBuffer ? new Uint8Array(input) : new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
      let out = '', i = 0;
      while (i < b.length) {
        let c = b[i++];
        if (c > 0x7f) {
          const n = c >= 0xf0 ? 3 : c >= 0xe0 ? 2 : 1;
          c &= n === 3 ? 0x07 : n === 2 ? 0x0f : 0x1f;
          for (let k = 0; k < n && i < b.length; k++) c = (c << 6) | (b[i++] & 0x3f);
        }
        if (c > 0xffff) { c -= 0x10000; out += String.fromCharCode(0xd800 + (c >> 10), 0xdc00 + (c & 0x3ff)); }
        else out += String.fromCharCode(c);
      }
      return out;
    }
  };
}
if (!g.EventTarget) {
  g.EventTarget = class {
    private l = new Map<string, Set<(e: any) => void>>();
    addEventListener(t: string, f: (e: any) => void) { if (!this.l.has(t)) this.l.set(t, new Set()); this.l.get(t)!.add(f); }
    removeEventListener(t: string, f: (e: any) => void) { this.l.get(t)?.delete(f); }
    dispatchEvent(e: any) { this.l.get(e.type)?.forEach((f) => f(e)); return true; }
  };
}
if (!g.Event) g.Event = class { type: string; constructor(t: string) { this.type = t; } };
if (!g.CustomEvent) g.CustomEvent = class extends g.Event { detail: any; constructor(t: string, o?: { detail?: any }) { super(t); this.detail = o?.detail; } };
// Protobuf (SABR requests) writes long strings with TextEncoder.encodeInto and needs `written` back.
// Hermes' encodeInto didn't give it ("invalid uint32: undefined" on every SABR request after the first),
// so use one built on encode() that always reports read/written.
{
  const TE = g.TextEncoder;
  const encode = TE.prototype.encode;
  TE.prototype.encodeInto = function (src: string, dest: Uint8Array) {
    const b: Uint8Array = encode.call(this, src);
    const n = Math.min(b.length, dest.length);
    dest.set(n === b.length ? b : b.subarray(0, n));
    return { read: src.length, written: n };
  };
}
