#!/bin/bash
# AVENTOR – põe o servidor de rotas do mundo inteiro a instalar-se numa máquina nova (netcup VPS 8000, Ubuntu 24.04), por SSH como root:
#   curl -fsSL https://raw.githubusercontent.com/aventorgo/aventor-mapas/main/servidor-rotas/mundo.sh | bash
# Confere a máquina, corre o instalar.sh por trás (continua com a ligação fechada) e espera que a preparação dos mapas comece.
# Correr outra vez não estraga nada: mostra em que ponto está.
set -uo pipefail
A=/opt/aventor; LI=/var/log/aventor-instalar.log; LA=/var/log/aventor-atualizar.log
MIN=${MINIMO_GB:-800}; URL=${INSTALAR_URL:-https://raw.githubusercontent.com/aventorgo/aventor-mapas/main/servidor-rotas/instalar.sh}
erro() { echo; echo "PAROU: $1"; echo "Mande esta mensagem ao Claude."; exit 1; }
# o processo do instalador fica vivo enquanto os mapas se preparam: o fim da instalação vê-se no registo
instalado() { grep -q '^instalado: ' $LI 2>/dev/null; }
corre() { ! instalado && pgrep -f aventor-instalar.sh >/dev/null; }
prepara() { pgrep -f servidor-rotas/atualizar.sh >/dev/null; }

[ "$(id -u)" = 0 ] || erro "é preciso entrar como root"
if [ -e $A/ativo/valhalla.json ]; then echo "Os mapas já estão prontos: $(cat $A/URL)"; cat $A/publico/medidas.txt; exit 0; fi
if ! corre && ! prepara; then
  . /etc/os-release; [ "$VERSION_ID" = 24.04 ] || erro "o sistema é $PRETTY_NAME e tem de ser Ubuntu 24.04"
  L=$(df -BG --output=avail / | tail -1 | tr -dc 0-9); [ "$L" -ge "$MIN" ] || erro "só há $L GB livres e são precisos $MIN (faltou escolher a partição grande)"
  echo "Máquina certa: $PRETTY_NAME, $(nproc) processadores, $(free -g | awk '/^Mem/{print $2}') GB de memória, $L GB livres."
  curl -fsSL --retry 5 -o /root/aventor-instalar.sh "$URL" || erro "não consegui baixar o instalador"
  : > $LI
  SENHA_SSH=1 PAISES=${PAISES:-mundo} setsid nohup bash /root/aventor-instalar.sh </dev/null >/dev/null 2>&1 &
  sleep 3
fi
echo "A instalar. Leva uns minutos, não feche ainda."
for i in $(seq 120); do
  if instalado && { prepara || [ -e $A/ativo/valhalla.json ]; }; then
    echo; echo "PRONTO: pode fechar o computador. O servidor continua sozinho e leva de 10 a 24 horas ou mais."
    echo "Para acompanhar: $(cat $A/URL)/estado.txt"; tail -n 1 $LA 2>/dev/null; exit 0
  fi
  corre || { sleep 3; prepara || [ -e $A/ativo/valhalla.json ] || erro "a preparação não está a correr: $(tail -qn 4 $LI $LA 2>/dev/null | tr '\n' ' ')"; }
  printf .; sleep 10
done
erro "passaram 20 minutos: $(tail -n 4 $LI | tr '\n' ' ')"
