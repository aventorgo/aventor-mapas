#!/bin/bash
# AVENTOR – servidor de rotas próprio (Valhalla) numa máquina Ubuntu 24.04, x86 ou arm64 (netcup VPS 8000, Hetzner CX43 ou CAX31, Oracle Ampere A1).
# Corre UMA vez, sozinho, quando a máquina é criada (cloud-init). Pode correr outra vez sem estragar nada.
# O que faz:
# Mundo inteiro (netcup VPS 8000): servidor-rotas/mundo.sh, que corre este por trás.
#   1. memória extra (swap 8 GB; 32 GB no mundo) e ferramentas (docker, osmium, caddy)
#   2. abre as portas 80/443 na firewall interna do Ubuntu da Oracle (só a 22 vem aberta)
#   3. HTTPS grátis automático (Caddy + Let's Encrypt) em <ip>.sslip.io — não precisa de domínio
#   4. primeira preparação dos mapas (atualizar.sh, demora horas) e atualização todos os meses (dia 4, 01:00 UTC)
set -euxo pipefail
exec >>/var/log/aventor-instalar.log 2>&1
export DEBIAN_FRONTEND=noninteractive
A=/opt/aventor
mkdir -p $A

if ! swapon --show | grep -q /swapfile; then
  fallocate -l $([ "${PAISES:-}" = mundo ] && [ "$(df -BG --output=avail / | tail -1 | tr -dc 0-9)" -gt 800 ] && echo 32G || echo 8G) /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  grep -q /swapfile /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

# máquina acabada de criar: o Ubuntu ainda pode estar a atualizar-se sozinho e a segurar o apt (até 15 min)
for i in $(seq 30); do apt-get update -q && break; [ $i -lt 30 ] || exit 1; sleep 30; done
apt-get -o DPkg::Lock::Timeout=900 install -y -q docker.io osmium-tool python3-venv caddy git curl jq iptables-persistent
# pyosmium recente (o do Ubuntu 24.04 é antigo demais para scripts/pesos_camiao.py)
[ -x $A/venv/bin/python ] || python3 -m venv $A/venv
$A/venv/bin/pip install -q --upgrade osmium
systemctl enable --now docker

for P in 80 443; do
  iptables -C INPUT -p tcp -m state --state NEW --dport $P -j ACCEPT 2>/dev/null || iptables -I INPUT 1 -p tcp -m state --state NEW --dport $P -j ACCEPT
done
netfilter-persistent save || true

if [ -d $A/repo/.git ]; then git -C $A/repo pull -q; else git clone -q --depth 1 https://github.com/aventorgo/aventor-mapas $A/repo; fi

IP=$(curl -fsS https://api.ipify.org || curl -fsS https://ifconfig.me)
HOST="${IP//./-}.sslip.io"
echo "https://$HOST" > $A/URL
cat > /etc/caddy/Caddyfile <<CADDY
$HOST {
  encode gzip
  request_body {
    max_size 2MB
  }
  @pre method OPTIONS
  handle @pre {
    header Access-Control-Allow-Origin *
    header Access-Control-Allow-Methods "GET, POST, OPTIONS"
    header Access-Control-Allow-Headers Content-Type
    respond 204
  }
  @txt path /medidas.txt /estado.txt
  handle @txt {
    root * $A/publico
    file_server
  }
  handle {
    reverse_proxy 127.0.0.1:8002 {
      header_down Access-Control-Allow-Origin *
    }
  }
}
CADDY
mkdir -p $A/publico
# visto num teste: o caddy pode falhar ao reiniciar logo a seguir a ser instalado; tenta de novo e, se não der, os mapas preparam-se na mesma
for i in 1 2 3 4 5 6; do systemctl restart caddy && break; journalctl -u caddy -n 15 --no-pager; systemctl reset-failed caddy || true; sleep 10; done

# entrada por SSH só com chave (nunca por senha); a consola do site do fornecedor continua a funcionar
# SENHA_SSH=1 (mundo.sh): continua a aceitar a senha, para se poder voltar a entrar enquanto o mundo se prepara; o fail2ban trava quem tenta adivinhar
if [ -n "${SENHA_SSH:-}" ]; then
  apt-get -o DPkg::Lock::Timeout=900 install -y -q fail2ban python3-systemd
  printf '[sshd]\nenabled = true\nbackend = systemd\nmaxretry = 5\nbantime = 1h\n' > /etc/fail2ban/jail.d/aventor.conf
  systemctl enable fail2ban; systemctl restart fail2ban
else
  echo 'PasswordAuthentication no' > /etc/ssh/sshd_config.d/00-aventor.conf
  systemctl reload ssh || true
fi

cat > /etc/cron.d/aventor-rotas <<'CRON'
# mapas novos da Geofabrik todos os meses (dia 4, 01:00 UTC); o servidor continua a responder com os antigos enquanto prepara
0 1 4 * * root git -C /opt/aventor/repo pull -q; nice -n 10 bash /opt/aventor/repo/servidor-rotas/atualizar.sh >> /var/log/aventor-atualizar.log 2>&1
# se o Valhalla parar por algum motivo, volta a arrancar
*/10 * * * * root [ -e /opt/aventor/ativo/valhalla.json ] && ! docker ps -q -f name=^valhalla$ | grep -q . && bash /opt/aventor/repo/servidor-rotas/arrancar.sh >> /var/log/aventor-atualizar.log 2>&1
# https://<ip>.sslip.io/estado.txt: em que ponto vai a preparação (para ver do telemóvel)
*/5 * * * * root { date -u; pgrep -f servidor-rotas/atualizar.sh >/dev/null && echo "a preparar" || echo "parado"; df -h / | tail -1; tail -c 1500 /var/log/aventor-atualizar.log | tr '\r' '\n' | tail -n 12; } > /opt/aventor/publico/estado.txt 2>&1
CRON

# primeira preparação (só se ainda não há mapas)
[ -e $A/ativo/valhalla.json ] || nohup nice -n 10 bash $A/repo/servidor-rotas/atualizar.sh >> /var/log/aventor-atualizar.log 2>&1 &
echo "instalado: $(cat $A/URL)"
