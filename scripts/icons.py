# Draws the app icons with rsvg-convert (python3 scripts/icons.py). Only needed if you change the icon.
import pathlib, subprocess
root = pathlib.Path(__file__).parent.parent
def mark(small):
    stitches = '' if small else ''.join(f'M{x-6} {y}h12' for x in (-31, 31) for y in range(-72, 73, 24))
    lines = 'M-15 -88V88M15 -88V88' if small else 'M-9 -90V90M9 -90V90'
    return f'''<g fill="none" stroke-linecap="round" stroke-linejoin="round"><path stroke="#fff" stroke-width="78" d="M0 0V278M194 37L92 139L194 241"/>
<circle cx="246" cy="139" r="56" fill="url(#ball)"/><g transform="translate(246 139) rotate(28) scale(.56)" stroke="#6b0a1c" stroke-width="{13 if small else 8}"><path d="{lines}{stitches}"/></g></g>'''
def svg(kind, small):
    k = {'full': 1, 'fore': .62}[kind]
    back = '<rect width="512" height="512" fill="url(#bg)"/>' if kind == 'full' else ''
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><defs><linearGradient id="bg" x1="0" y1="0" x2=".5" y2="1"><stop stop-color="#c81a3a"/><stop offset="1" stop-color="#7d0a1e"/></linearGradient>
<radialGradient id="ball" cx=".34" cy=".28" r=".95"><stop stop-color="#ffe3a0"/><stop offset="1" stop-color="#eda92f"/></radialGradient></defs>{back}<g transform="translate(256 256) scale({k}) translate(-131.5 -139)">{mark(small)}</g></svg>'''
jobs = [(192, root/'public/icon-192.png', 'full'), (512, root/'public/icon-512.png', 'full')]
res = root/'android/app/src/main/res'
for d, m in dict(mdpi=1, hdpi=1.5, xhdpi=2, xxhdpi=3, xxxhdpi=4).items():
    for n in ('ic_launcher', 'ic_launcher_round'): jobs.append((int(48*m), res/f'mipmap-{d}/{n}.png', 'full'))
    jobs.append((int(108*m), res/f'mipmap-{d}/ic_launcher_foreground.png', 'fore'))
for size, path, kind in jobs:
    subprocess.run(['rsvg-convert', '-w', str(size), '-h', str(size), '-o', str(path)], input=svg(kind, size < 150).encode(), check=True)
