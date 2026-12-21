"""AVENTOR – preço do gasóleo nos postos (fontes oficiais abertas), para o app mostrar o preço dos postos da rota.
Corre todos os dias no GitHub Actions (workflow precos.yml) e publica precos/<pais>.json.gz no ramo "precos".
Linha de cada posto: [lon, lat, preço gasóleo €/L, "AAAA-MM-DD HH:MM" da atualização, nome/marca].
Fontes (dados públicos dos governos; cada país só entra se o download e a leitura funcionarem):
  es  Ministerio para la Transición Ecológica – API REST "PreciosCarburantes/EstacionesTerrestres" (campo "Precio Gasoleo A")
  fr  prix-carburants.gouv.fr – flux instantané (donnees.roulez-eco.fr/opendata/instantane, XML, Licence Ouverte)
  it  MIMIT – prezzo_alle_8.csv + anagrafica_impianti_attivi.csv (IODL 2.0)
  pt  DGEG – precoscombustiveis.dgeg.gov.pt API PesquisarPostos (Gasóleo simples, id 2101)
  br  ANP – levantamento mensal de preços (dados abertos, sem coordenadas): média por município em br-municipios.json.gz
      {"UF|MUNICIPIO": [média diesel S10, média diesel comum, n.º de recolhas, data mais recente]}
Uso: python3 precos.py SAIDA [es,fr,it,pt]"""
import csv, gzip, io, json, os, sys, time, urllib.request, zipfile, xml.etree.ElementTree as ET
UA = {'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AVENTOR-dados/1.0 (+https://github.com/juliooliveirabra/aventor-mapas)', 'Accept': 'application/json, text/plain, */*'}
def get(u, t=180):
    for k in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=t) as r: return r.read()
        except Exception as e:
            print('  tentativa', k + 1, u, e, flush=True); time.sleep(10 * (k + 1))
    raise RuntimeError('falhou: ' + u)
num = lambda s: float(str(s).replace('€', '').replace(',', '.').strip())
def es():
    j = json.loads(get('https://sedeaplicaciones.minetur.gob.es/ServiciosRESTCarburantes/PreciosCarburantes/EstacionesTerrestres/').decode('utf-8-sig'))
    f = j.get('Fecha', ''); d = f[6:10] + '-' + f[3:5] + '-' + f[0:2] + ' ' + f[11:16] if len(f) >= 16 else ''
    out = []
    for s in j['ListaEESSPrecio']:
        try: out.append([round(num(s['Longitud (WGS84)']), 5), round(num(s['Latitud']), 5), round(num(s['Precio Gasoleo A']), 3), d, (s.get('Rótulo') or '').strip()[:40]])
        except Exception: pass
    return out
def fr():
    z = zipfile.ZipFile(io.BytesIO(get('https://donnees.roulez-eco.fr/opendata/instantane')))
    root = ET.fromstring(z.read(z.namelist()[0]))
    out = []
    for p in root.iter('pdv'):
        try:
            g = [x for x in p.iter('prix') if x.get('nom') == 'Gazole']
            if not g: continue
            g = g[0]; v = float(g.get('valeur')); v = v / 1000 if v > 100 else v
            out.append([round(float(p.get('longitude')) / 100000, 5), round(float(p.get('latitude')) / 100000, 5), round(v, 3), (g.get('maj') or '')[:16].replace('T', ' '), (p.findtext('ville') or '').strip()[:40]])
        except Exception: pass
    return out
def it():
    def rows(u):
        t = get(u).decode('utf-8', 'replace').splitlines()
        print('  ', u.split('/')[-1], len(t), 'linhas:', t[:3], flush=True)
        if len(t) > 1 and t[0].lower().startswith('idimpianto'): t = ['x'] + t   # sem a linha "Estrazione del …"
        sep = '|' if t[1].count('|') > t[1].count(';') else ';'
        return list(csv.reader(t[2:], delimiter=sep)), t[1].split(sep)
    pr, hp = rows('https://www.mimit.gov.it/images/exportCSV/prezzo_alle_8.csv')
    an, ha = rows('https://www.mimit.gov.it/images/exportCSV/anagrafica_impianti_attivi.csv')
    print('  cabeçalhos', hp, ha[:10], flush=True)
    best = {}
    for r in pr:
        try:
            if 'gasolio' not in r[1].lower() or 'premium' in r[1].lower() or 'speciale' in r[1].lower(): continue
            v = num(r[2]); k = r[0]
            if r[3] == '1' and (k not in best or v < best[k][0]): best[k] = (v, r[4][6:10] + '-' + r[4][3:5] + '-' + r[4][0:2] + ' ' + r[4][11:16])
        except Exception: pass
    out = []
    for r in an:
        try:
            if r[0] in best: out.append([round(num(r[-1]), 5), round(num(r[-2]), 5), round(best[r[0]][0], 3), best[r[0]][1], (r[2] or r[1]).strip()[:40]])
        except Exception: pass
    return out
def pt():
    j = json.loads(get('https://precoscombustiveis.dgeg.gov.pt/api/PrecoComb/PesquisarPostos?idsTiposComb=2101&idMarca=&idTipoPosto=&idDistrito=&idsMunicipios=&qtdPorPagina=99999&pagina=1'))
    out = []
    for s in j.get('resultado') or []:
        try: out.append([round(float(s['Longitude']), 5), round(float(s['Latitude']), 5), round(num(s['Preco']), 3), str(s.get('DataAtualizacao') or '')[:16], (s.get('Marca') or s.get('Nome') or '').strip()[:40]])
        except Exception: pass
    return out
def br_municipios():
    """Brasil (21/12, plano global): ANP – Levantamento de Preços, dados abertos mensais (gov.br/anp … /shpc/dsan/<ano>).
    Os ficheiros NÃO têm coordenadas (só UF, município e morada; metadados da série histórica), por isso o app mostra a MÉDIA
    do diesel no município do posto, não o preço do posto. Nomes dos ficheiros mudam de mês para mês: procura na página do ano
    os links .csv com "diesel" e usa o mais recente (prefixo do mês "07-", "06-"…)."""
    import re, unicodedata
    links = []
    for ano in (time.gmtime().tm_year, time.gmtime().tm_year - 1):
        try: html = get('https://www.gov.br/anp/pt-br/centrais-de-conteudo/dados-abertos/arquivos/shpc/dsan/%d' % ano, 60).decode('utf-8', 'replace')
        except Exception as e: print('  sem página', ano, e, flush=True); continue
        for h in sorted(set(re.findall(r'href="([^"]+dsan/%d/(\d\d)-[^"]*diesel[^"]*?)(?:/view)?"' % ano, html, re.I)), key=lambda x: x[1], reverse=True):
            links.append((ano, h[1], h[0].split('/view')[0]))
        if links: break
    if not links: raise RuntimeError('nenhum ficheiro de diesel na ANP')
    ano, mes, url = links[0]; print('  ANP', ano, mes, url, flush=True)
    import urllib.parse
    raw = get(urllib.parse.quote(url, safe=':/%'), 300)
    try: txt = raw.decode('utf-8-sig')
    except UnicodeDecodeError: txt = raw.decode('latin-1')
    lines = txt.splitlines(); sep = ';' if lines[0].count(';') >= lines[0].count(',') else ','
    rd = csv.reader(lines, delimiter=sep); head = [h.strip().lower() for h in next(rd)]
    print('  colunas', head, flush=True)
    col = lambda *ks: next(i for i, h in enumerate(head) if all(k in h for k in ks))
    iu, im, ip, iv, idt = col('estado'), col('munic'), col('produto'), col('valor de venda'), col('data')
    norm = lambda t: ''.join(c for c in unicodedata.normalize('NFD', t.upper().strip()) if unicodedata.category(c) != 'Mn')
    acc = {}
    for r in rd:
        try:
            prod = r[ip].upper(); v = num(r[iv])
            if 'DIESEL' not in prod or not 2 < v < 15: continue
            k = r[iu].strip().upper() + '|' + norm(r[im]); a = acc.setdefault(k, [[], [], ''])
            a[0 if 'S10' in prod else 1].append(v)
            d = r[idt].strip(); d = d[6:10] + '-' + d[3:5] + '-' + d[0:2] if len(d) >= 10 and d[2] == '/' else d[:10]
            if d > a[2]: a[2] = d
        except Exception: pass
    avg = lambda l: round(sum(l) / len(l), 3) if l else None
    return {k: [avg(a[0]), avg(a[1]), len(a[0]) + len(a[1]), a[2]] for k, a in acc.items()}
FONTES = {'es': es, 'fr': fr, 'it': it, 'pt': pt}
if __name__ == '__main__':
    saida = sys.argv[1]; os.makedirs(saida, exist_ok=True)
    quais = sys.argv[2].split(',') if len(sys.argv) > 2 and sys.argv[2] else list(FONTES)
    idx = {'v': 1, 't': time.strftime('%Y-%m-%d %H:%M', time.gmtime()), 'paises': {}}
    for cc in quais:
        try:
            rows = [r for r in FONTES[cc]() if 0.5 < r[2] < 4 and -30 < r[0] < 45 and 30 < r[1] < 72]
            if len(rows) < 100: raise RuntimeError('só %d postos' % len(rows))
            with gzip.open(os.path.join(saida, cc + '.json.gz'), 'wt', encoding='utf-8') as f: json.dump(rows, f, separators=(',', ':'), ensure_ascii=False)
            idx['paises'][cc] = {'n': len(rows), 'exemplo': rows[0]}
            print(cc, len(rows), 'postos, ex.', rows[0], flush=True)
        except Exception as e:
            print('::warning::%s sem preços: %s' % (cc, e), flush=True)
    if not len(sys.argv) > 2 or 'br' in sys.argv[2].split(','):
        try:
            m = br_municipios()
            if len(m) < 100: raise RuntimeError('só %d municípios' % len(m))
            with gzip.open(os.path.join(saida, 'br-municipios.json.gz'), 'wt', encoding='utf-8') as f: json.dump(m, f, separators=(',', ':'), ensure_ascii=False)
            k0 = next(iter(m)); idx['paises']['br'] = {'municipios': len(m), 'exemplo': [k0] + m[k0]}
            print('br', len(m), 'municípios, ex.', k0, m[k0], flush=True)
        except Exception as e:
            print('::warning::br sem preços: %s' % e, flush=True)
    json.dump(idx, open(os.path.join(saida, 'index.json'), 'w'), ensure_ascii=False)
    if not idx['paises']: sys.exit('nenhum país')
