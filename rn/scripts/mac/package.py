#!/usr/bin/env python3
"""Finishes the unsigned Mac app: frameworks in the shape macOS asks for, the path to them, an ad-hoc signature.

Xcode's own signing stopped on React.framework ("bundle format is ambiguous"): the prebuilt ones come flat like on the
iPhone, or flat and versioned at once. Usage: package.py Dripring.app Mac.entitlements
"""
import os, shutil, subprocess, sys
from pathlib import Path


def run(*a, **k):
    r = subprocess.run(a, text=True, capture_output=True, **k)
    if r.returncode:
        sys.exit(f'{" ".join(a)}\n{r.stdout}{r.stderr}')
    return r.stdout


def versioned(fw: Path):
    """Name.framework/{Name,Resources,...} -> links into Versions/A, where everything really is."""
    top = fw / 'Versions'
    real = [p for p in top.iterdir() if p.is_dir() and not p.is_symlink()] if top.is_dir() else []
    a = next((p for p in real if p.name != 'Current'), real[0] if real else top / 'A')
    if a.name == 'Current':
        a = a.rename(top / 'A')
    a.mkdir(parents=True, exist_ok=True)
    for p in list(fw.iterdir()):
        if p.name == 'Versions':
            continue
        if p.is_symlink():
            p.unlink()
        elif p.name == '_CodeSignature' or p.name in ('Headers', 'PrivateHeaders', 'Modules'):
            shutil.rmtree(p)
        else:
            to = a / 'Resources' / p.name if p.name != fw.stem and p.name != 'Resources' and p.suffix != '.dylib' else a / p.name
            to.parent.mkdir(exist_ok=True)
            if to.exists():
                shutil.rmtree(p) if p.is_dir() else p.unlink()
            else:
                shutil.move(str(p), str(to))
    for junk in ('_CodeSignature', 'Headers', 'PrivateHeaders', 'Modules'):
        q = a / junk
        if q.is_symlink(): q.unlink()
        elif q.exists(): shutil.rmtree(q)
    cur = top / 'Current'
    if cur.is_symlink(): cur.unlink()
    elif cur.exists(): shutil.rmtree(cur)
    cur.symlink_to(a.name)
    for p in a.iterdir():
        (fw / p.name).symlink_to(f'Versions/Current/{p.name}')
    print('  ', fw.name, '->', sorted(p.name for p in a.iterdir()))


app, entitlements = Path(sys.argv[1]), sys.argv[2]
exe, inside = app / 'Contents/MacOS/Dripring', app / 'Contents/Frameworks'
print('frameworks:')
for fw in sorted(inside.glob('*.framework')):
    versioned(fw)
need = '@executable_path/../Frameworks'
if need not in run('otool', '-l', str(exe)):
    run('install_name_tool', '-add_rpath', need, str(exe))
    print('added the path to them')
print(run('otool', '-L', str(exe)).replace('\n\t/', '\n   /')[:3000])
subprocess.run(['xattr', '-cr', str(app)])
for lib in sorted(inside.iterdir()) if inside.is_dir() else []:
    run('codesign', '--force', '--sign', '-', '--timestamp=none', str(lib))
run('codesign', '--force', '--sign', '-', '--timestamp=none', '--entitlements', entitlements, '--generate-entitlement-der', str(app))
print(subprocess.run(['codesign', '--verify', '--deep', '--strict', '--verbose=2', str(app)], text=True, capture_output=True).stderr)
