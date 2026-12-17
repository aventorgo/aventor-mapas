#!/usr/bin/env python3
"""AVENTOR – pacote "base" (base.zip): estilos do OpenFreeMap, letras (glifos) e símbolos (sprites) guardados com o nome
que o app procura em mapas/_cache (sha1 do endereço; ver OfflineMaps.cacheName). Uso: base.py <saida.zip>"""
import hashlib, json, sys, urllib.request, zipfile
OFM = 'https://tiles.openfreemap.org/styles/'
STYLES = ['liberty', 'dark', 'fiord']
# letras: latim, latim alargado, grego, cirílico, pontuação, símbolos (chega para a Europa)
RANGES = ['0-255', '256-511', '512-767', '768-1023', '1024-1279', '1280-1535', '7680-7935', '7936-8191', '8192-8447', '8448-8703', '8704-8959', '9472-9727', '65024-65279', '65280-65535']
def get(u):
    req = urllib.request.Request(u.replace(' ', '%20'), headers={'User-Agent': 'aventor-mapas-build'})
    with urllib.request.urlopen(req, timeout=60) as r: return r.read()
name = lambda u: hashlib.sha1(u.encode('utf-8')).hexdigest()
z = zipfile.ZipFile(sys.argv[1], 'w', zipfile.ZIP_DEFLATED)
seen, fonts, sprites = set(), set(), set()
def put(u, b):
    if u in seen: return
    seen.add(u); z.writestr(name(u), b)
for s in STYLES:
    u = OFM + s; b = get(u); put(u, b); st = json.loads(b)
    for src in st.get('sources', {}).values():
        if src.get('url'): put(src['url'], get(src['url']))
    sp = st.get('sprite')
    if isinstance(sp, str): sprites.add(sp)
    for l in st.get('layers', []):
        f = (l.get('layout') or {}).get('text-font')
        if isinstance(f, list) and all(isinstance(x, str) for x in f): fonts.add(','.join(f))
    glyphs = st.get('glyphs')
for sp in sprites:
    for ext in ('.json', '.png', '@2x.json', '@2x.png'):
        try: put(sp + ext, get(sp + ext))
        except Exception as e: print('sprite falhou', sp + ext, e)
for f in sorted(fonts):
    for r in RANGES:
        u = glyphs.replace('{fontstack}', f).replace('{range}', r)
        try: put(u, get(u))
        except Exception as e: print('letra falhou', u, e)
z.close()
print('ficheiros', len(seen), 'fontes', sorted(fonts))
