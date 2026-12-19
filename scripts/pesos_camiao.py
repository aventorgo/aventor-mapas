#!/usr/bin/env python3
"""AVENTOR – limites de peso que o Valhalla não lê, passados para etiquetas que ele lê, ANTES de gerar a rota offline.

Facto (18/12/2026, lua/graph.lua do Valhalla): o motor lê maxweight, maxweight:forward/backward e maxaxleload,
mas NÃO lê maxweightrating (o sinal francês de "peso total autorizado", muito usado em França). Na comparação com a
HERE (Girona → Belfort) o Valhalla atravessou 109 vias assim; a HERE nenhuma.

Regras (só vias com highway=*; nada é apagado, só acrescentado):
  1. maxweightrating (ou maxweightrating:hgv) e sem maxweight → maxweight = esse valor.
  2. Se a exceção (…:conditional) libera "destination" ou "delivery" e o limite é ≤ 3,5 t (todos os camiões):
     em vez de maxweight → hgv=destination (o Valhalla deixa entrar só para chegar ou partir dali).
     Com limite > 3,5 t e exceção, fica maxweight (mais seguro: um camião mais leve do que o limite passa à mesma).
  3. Se já há hgv=no / hgv=destination / maxweight, não mexe.
  4. (19/12/2026, rota ADR) Túneis com categoria ADR B, C, D ou E (hazmat:adr_tunnel_cat) e sem etiqueta hazmat →
     hazmat=no. Facto (lua/graph.lua 3.6.3): o Valhalla junta hazmat, hazmat:water e hazmat:A..E num só "sim/não" e
     NÃO lê hazmat:adr_tunnel_cat; um túnel só com essa etiqueta era atravessado por camiões ADR. Como o motor não
     distingue códigos de túnel, offline um camião ADR evita todos os túneis B–E (lado seguro); online a HERE usa o
     código de túnel exato do perfil. Categoria A = sem restrição → não mexe.

Uso (rápido: o Python só vê as poucas vias com maxweightrating; o resto do ficheiro é copiado pelo osmium em C++):
  osmium tags-filter -R entrada.osm.pbf w/maxweightrating w/maxweightrating:hgv -o sel.osm.pbf
  python3 pesos_camiao.py sel.osm.pbf mudancas.osc
  osmium apply-changes entrada.osm.pbf mudancas.osc -o saida.osm.pbf
"""
import re
import sys

import osmium

EXC = re.compile(r'none\s*@\s*\(?\s*(destination|delivery)', re.I)


def toneladas(v):
    m = re.match(r'\s*([\d.,]+)\s*(kg|t|st)?', str(v or ''))
    if not m:
        return None
    try:
        n = float(m.group(1).replace(',', '.'))
    except ValueError:
        return None
    if m.group(2) == 'kg':
        n /= 1000
    elif m.group(2) == 'st':
        n *= 0.907
    return n


def tunel_adr(t):
    cat = str(t.get('hazmat:adr_tunnel_cat', '')).strip().upper()[:1]
    if 'highway' in t and t.get('tunnel', 'no') != 'no' and cat in ('B', 'C', 'D', 'E') and 'hazmat' not in t:
        return {'hazmat': 'no'}
    return {}


def novas_tags(t):
    """devolve {chave: valor} a acrescentar, ou {} se nada muda."""
    out = tunel_adr(t)
    out.update(peso(t))
    return out


def peso(t):
    if 'highway' not in t or 'maxweight' in t or t.get('hgv') in ('no', 'destination', 'delivery', 'private'):
        return {}
    v = t.get('maxweightrating:hgv') or t.get('maxweightrating')
    n = toneladas(v)
    if n is None or n <= 0:
        return {}
    cond = (t.get('maxweightrating:conditional', '') + ' ' + t.get('maxweightrating:hgv:conditional', ''))
    if EXC.search(cond) and n <= 3.5:
        return {'hgv': 'destination'}
    return {'maxweight': ('%g' % round(n, 2))}


class Pesos(osmium.SimpleHandler):
    """lê só as vias selecionadas e escreve um ficheiro de alterações (.osc) com a versão +1 das que mudam."""
    def __init__(self, w):
        super().__init__(); self.w = w; self.n_peso = 0; self.n_dest = 0; self.n_adr = 0

    def way(self, o):
        t = dict((tag.k, tag.v) for tag in o.tags)
        extra = novas_tags(t)
        if not extra:
            return
        t.update(extra)
        self.n_peso += 'maxweight' in extra; self.n_dest += 'hgv' in extra; self.n_adr += 'hazmat' in extra
        self.w.add_way(o.replace(tags=t, version=(o.version or 0) + 1))


def main(a, b):
    w = osmium.SimpleWriter(b, overwrite=True)
    h = Pesos(w)
    h.apply_file(a)
    w.close()
    print('maxweightrating → maxweight: %d vias; → hgv=destination (exceção para destino, ≤3,5 t): %d vias; túneis ADR B–E → hazmat=no: %d vias' % (h.n_peso, h.n_dest, h.n_adr))


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
