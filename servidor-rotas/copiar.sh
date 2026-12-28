#!/bin/bash
# AVENTOR – deixa as rotas prontas desta máquina à disposição do GitHub, para guardar uma cópia nossa (workflow copiar-rotas.yml).
#   curl -fsSL https://raw.githubusercontent.com/aventorgo/aventor-mapas/main/servidor-rotas/copiar.sh | bash
# Não apaga nem muda as rotas e o servidor não pára. Correr outra vez não estraga nada.
#   1. põe em /opt/aventor/copia uma segunda entrada para os mesmos ficheiros (não gasta disco e fica lá se os mapas forem trocados)
#   2. abre https://<endereço>/copia/ no Caddy, só para leitura (são só dados do OpenStreetMap)
#   3. por trás, calcula a soma de cada parte e escreve copia/lista.json: é o sinal de que se pode copiar
set -euo pipefail
A=${AVENTOR_DIR:-/opt/aventor}; CF=${CADDYFILE:-/etc/caddy/Caddyfile}; LOG=${COPIA_LOG:-/var/log/aventor-copia.log}
C=$A/copia
erro() { echo "PAROU: $1"; echo "Mande esta mensagem ao Claude."; exit 1; }
[ "$(id -u)" = 0 ] || erro "é preciso entrar como root"
B=$(readlink -e $A/ativo) && [ -s "$B/rota.tar" ] || erro "não há rotas prontas nesta máquina"

mkdir -p $C
# a primeira cópia fica: se os mapas forem trocados depois, a lista e os ficheiros continuam a bater certo
if [ ! -s $C/lista.json ]; then
  for f in rota.tar admin.sqlite tz.sqlite valhalla.json; do [ ! -s "$B/$f" ] || ln -f "$B/$f" "$C/$f"; done
fi
chmod a+rx $C; chmod a+r $C/*

if ! grep -q 'handle_path /copia/\*' $CF; then
  cp -p $CF $CF.antes-copia
  python3 - $CF $C <<'PY'
import sys
f, c = sys.argv[1:]
t = open(f).read()
marca = '  @txt path '
assert t.count(marca) == 1
open(f, 'w').write(t.replace(marca, '  handle_path /copia/* {\n    root * %s\n    file_server\n  }\n%s' % (c, marca)))
PY
  if ! { caddy validate --adapter caddyfile --config $CF && caddy reload --adapter caddyfile --config $CF; } >>$LOG 2>&1; then
    cp -p $CF.antes-copia $CF; erro "o Caddy não aceitou a mudança e ficou como estava: $(tail -n 2 $LOG | tr '\n' ' ')"
  fi
fi

if [ -s $C/lista.json ]; then echo "PRONTO: a lista já existe. Pode fechar."; exit 0; fi
if [ -s $C/.pid ] && kill -0 "$(cat $C/.pid)" 2>/dev/null; then echo "PRONTO: já está a preparar a lista. Pode fechar."; exit 0; fi
cat > $C/.lista.py <<'PY'
import concurrent.futures as cf, datetime, hashlib, json, os, sys
c, parte = sys.argv[1], int(sys.argv[2])
def soma(f, ini, n):
    h = hashlib.sha256()
    with open(f, 'rb') as x:
        x.seek(ini)
        while n:
            b = x.read(min(n, 1 << 22))
            if not b: raise SystemExit('ficheiro mais curto: ' + f)
            h.update(b); n -= len(b)
    return h.hexdigest()
fs = [f for f in ('rota.tar', 'admin.sqlite', 'tz.sqlite', 'valhalla.json') if os.path.exists(f'{c}/{f}')]
with cf.ThreadPoolExecutor(6) as p:
    l = []
    for f in fs:
        t = os.path.getsize(f'{c}/{f}')
        l.append((f, t, p.submit(soma, f'{c}/{f}', 0, t),
                  [(i, i * parte, min(parte, t - i * parte), p.submit(soma, f'{c}/{f}', i * parte, min(parte, t - i * parte))) for i in range((t + parte - 1) // parte)]))
    r = {'mapas_de': datetime.datetime.fromtimestamp(os.path.getmtime(f'{c}/rota.tar'), datetime.timezone.utc).strftime('%Y-%m-%d'), 'valhalla': '3.9.3',
         'ficheiros': [{'nome': f, 'bytes': t, 'sha256': s.result(), 'partes': [{'nome': f'{f}.{i:03d}', 'inicio': a, 'bytes': n, 'sha256': q.result()} for i, a, n, q in ps]} for f, t, s, ps in l]}
open(f'{c}/lista.tmp', 'w').write(json.dumps(r, indent=1))
os.chmod(f'{c}/lista.tmp', 0o644); os.rename(f'{c}/lista.tmp', f'{c}/lista.json')
print('lista pronta')
PY
setsid nohup nice -n 10 python3 $C/.lista.py $C ${PARTE:-1900000000} </dev/null >>$LOG 2>&1 9>&- &
echo $! > $C/.pid
echo "PRONTO: pode fechar o computador. A lista leva uns minutos e depois o GitHub copia sozinho."
