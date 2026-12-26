#!/usr/bin/env python3
"""Lista de todos os pacotes de mapas: pacotes.json (release "mapas") + pacotes-mundo.json (release "mapas-mundo").
São dois ficheiros porque o GitHub aceita no máximo 256 combinações por trabalho (128 pacotes x 2 partes) e 1000 ficheiros por release;
o segundo também não entra no Pontos OSM nem no servidor de rotas, que leem só o pacotes.json.
Uso (nos workflows, depois do checkout): pacotes.py   junta os dois no pacotes.json da máquina de trabalho (não gravar no repositório)"""
import json

def nome(src):
    """nome do extrato nos ficheiros e artefactos: o caminho inteiro (há duas "georgia": o país e o estado dos EUA)"""
    return src.replace('/', '-')

def ler(f):
    try: return json.load(open(f))
    except FileNotFoundError: return []

def todos():
    antigos, novos = ler('pacotes.json'), ler('pacotes-mundo.json')
    tem = {p['id'] for p in antigos}
    lista = antigos + [p for p in novos if p['id'] not in tem]
    por = {p['id']: p for p in lista}
    for p in lista:   # um vizinho é sempre dos dois lados: um país novo passa a ser vizinho dos que já existiam
        for n in p.get('nb', []):
            if p['id'] not in por[n]['nb']: por[n]['nb'].append(p['id'])
    return lista

if __name__ == '__main__':
    t = todos()
    json.dump(t, open('pacotes.json', 'w'), ensure_ascii=False, indent=1)
    print(len(t) - 1, 'pacotes')
