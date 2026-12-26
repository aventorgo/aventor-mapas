#!/bin/bash
# AVENTOR – servidor de rotas próprio (Valhalla) numa máquina Ubuntu 24.04, x86 ou arm64 (netcup VPS 8000, Hetzner CX43 ou CAX31, Oracle Ampere A1).
# Corre UMA vez, sozinho, quando a máquina é criada (cloud-init). Pode correr outra vez sem estragar nada.
# O que faz:
# Mundo inteiro (netcup VPS 8000): curl … | PAISES=mundo bash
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

apt-get update -q
apt-get install -y -q docker.io osmium-tool python3-venv caddy git curl jq iptables-persistent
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
  handle /medidas.txt {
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
systemctl restart caddy

# entrada por SSH só com chave (nunca por senha); a consola do site do fornecedor continua a funcionar
echo 'PasswordAuthentication no' > /etc/ssh/sshd_config.d/00-aventor.conf
systemctl reload ssh || true

cat > /etc/cron.d/aventor-rotas <<'CRON'
# mapas novos da Geofabrik todos os meses (dia 4, 01:00 UTC); o servidor continua a responder com os antigos enquanto prepara
0 1 4 * * root git -C /opt/aventor/repo pull -q; nice -n 10 bash /opt/aventor/repo/servidor-rotas/atualizar.sh >> /var/log/aventor-atualizar.log 2>&1
# se o Valhalla parar por algum motivo, volta a arrancar
*/10 * * * * root [ -e /opt/aventor/ativo/valhalla.json ] && ! docker ps -q -f name=^valhalla$ | grep -q . && bash /opt/aventor/repo/servidor-rotas/arrancar.sh >> /var/log/aventor-atualizar.log 2>&1
CRON

# primeira preparação (só se ainda não há mapas)
[ -e $A/ativo/valhalla.json ] || nohup nice -n 10 bash $A/repo/servidor-rotas/atualizar.sh >> /var/log/aventor-atualizar.log 2>&1 &
echo "instalado: $(cat $A/URL)"
