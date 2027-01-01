#!/usr/bin/env python3
"""Adds a Mac Catalyst slice to the Skia xcframeworks: their package ships iPhone and simulator ones only.

The code is the same arm64 (and, from the simulator slice, x86_64); what differs is the platform written in every
object file (LC_BUILD_VERSION), and the linker refuses to mix platforms. So the slice is a copy with that number changed.
Run before `pod install`; a second run changes nothing. WORKAROUND (docs/WORKAROUNDS.md, `skia-catalyst`).
"""
import plistlib, struct, sys
from pathlib import Path

CATALYST, MINOS = 6, 14 << 16
ARM64, X86_64 = 0x0100000C, 0x01000007


def objects(ar):
    """Offsets of the Mach-O files inside a static library."""
    assert ar[:8] == b'!<arch>\n', 'not a static library'
    at = 8
    while at + 60 <= len(ar):
        name, size = bytes(ar[at:at + 16]), int(ar[at + 48:at + 58])
        skip = int(name[3:].split()[0]) if name.startswith(b'#1/') else 0
        if ar[at + 60 + skip:at + 64 + skip] == b'\xcf\xfa\xed\xfe':
            yield at + 60 + skip
        at += 60 + size + (size & 1)


def retag(ar):
    done = other = 0
    for o in objects(ar):
        n, c, hit = struct.unpack_from('<I', ar, o + 16)[0], o + 32, False
        for _ in range(n):
            cmd, size = struct.unpack_from('<II', ar, c)
            if cmd == 0x32:  # LC_BUILD_VERSION: platform, minos, sdk
                struct.pack_into('<II', ar, c + 8, CATALYST, MINOS)
                hit = True
            c += size
        done, other = done + hit, other + (not hit)
    return done, other


def slices(path):
    b = path.read_bytes()
    magic, n = struct.unpack('>II', b[:8])
    if magic != 0xCAFEBABE:
        raise SystemExit(f'{path}: not a universal file')
    for i in range(n):
        cpu, sub, off, size, _ = struct.unpack_from('>IIIII', b, 8 + i * 20)
        yield cpu, sub & 0xFFFFFF, bytearray(b[off:off + size])


def main(root):
    for xc in sorted(Path(root).glob('*.xcframework')):
        info = plistlib.loads((xc / 'Info.plist').read_bytes())
        libs = info['AvailableLibraries']
        if any(l.get('SupportedPlatformVariant') == 'maccatalyst' for l in libs):
            continue
        name = libs[0]['LibraryPath']
        phone = next(l for l in libs if 'SupportedPlatformVariant' not in l)['LibraryIdentifier']
        sim = next(l for l in libs if l.get('SupportedPlatformVariant') == 'simulator')['LibraryIdentifier']
        parts = [next(a for c, s, a in slices(xc / phone / name) if (c, s) == (ARM64, 0)),
                 next(a for c, s, a in slices(xc / sim / name) if c == X86_64)]
        counts = [retag(p) for p in parts]
        out, off, head = b'', 1 << 14, struct.pack('>II', 0xCAFEBABE, 2)
        for (cpu, sub), p in zip(((ARM64, 0), (X86_64, 3)), parts):
            head += struct.pack('>IIIII', cpu, sub, off, len(p), 14)
            out += p + b'\0' * (-len(p) % (1 << 14))
            off += len(p) + (-len(p) % (1 << 14))
        d = xc / 'ios-arm64_x86_64-maccatalyst'
        d.mkdir(exist_ok=True)
        (d / name).write_bytes(head.ljust(1 << 14, b'\0') + out)
        entry = dict(BinaryPath=name, LibraryIdentifier=d.name, LibraryPath=name, SupportedArchitectures=['arm64', 'x86_64'], SupportedPlatform='ios', SupportedPlatformVariant='maccatalyst')
        libs.append(entry)
        (xc / 'Info.plist').write_bytes(plistlib.dumps(info))
        print(f'{xc.name}: arm64 {counts[0][0]} objects ({counts[0][1]} without a platform), x86_64 {counts[1][0]} ({counts[1][1]})')


main(sys.argv[1])
