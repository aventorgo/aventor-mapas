# AVENTOR – servidor de rotas próprio (Valhalla, grátis)

Para quê: rotas de camião com os **mapas OSM corrigidos da AVENTOR** (pesos de França `maxweightrating` → `maxweight`, túneis ADR),
**sem o limite de 10 pontos** do servidor público e sem depender dele para limites de velocidade, faixas e fronteiras (`trace_attributes`).
O app usa: servidor próprio → servidor público → mapas baixados no telemóvel. O endereço chega ao app sozinho (`GET /v1/config` do Worker).

## Onde corre
Oracle Cloud **Always Free** (verificado 20/12/2026 em docs.oracle.com):
- Ampere A1: 2 OCPU + 12 GB de memória (cortado de 4/24 em 15/06/2026), 200 GB de disco, 10 TB/mês de saída.
- A Oracle pode recolher máquinas "paradas" (7 dias com CPU, rede **e** memória < 20 %). O Valhalla guarda 2 × 1,5 GB de cache → memória > 20 %.
- **Nunca** fazer "Upgrade to Pay As You Go": no plano grátis não há cobrança.
- Riscos: falta de capacidade A1 ao criar ("Out of capacity": tentar outra vez mais tarde ou outro "Availability domain"); a Oracle já mudou as regras sem aviso.

## Criar a máquina (uma vez, no painel da Oracle)
1. Menu ☰ → Compute → Instances → **Create instance**.
2. Name: `aventor-rotas`. Image: **Canonical Ubuntu 24.04** (aarch64). Shape: **Ampere → VM.Standard.A1.Flex, 2 OCPU, 12 GB**.
3. Networking: deixar criar a rede nova com **IPv4 público**.
4. SSH keys: "Generate a key pair" e guardar a chave privada (só para emergências).
5. Boot volume: **Specify a custom boot volume size → 190 GB**.
6. Show advanced options → Management → **Paste cloud-init script** → colar:
   ```
   #!/bin/bash
   curl -fsSL https://raw.githubusercontent.com/aventorgo/aventor-mapas/main/servidor-rotas/instalar.sh | bash
   ```
7. **Create**. Copiar o "Public IP address".
8. Abrir as portas: na página da máquina → Subnet → Security List "Default…" → **Add Ingress Rules**:
   Source CIDR `0.0.0.0/0`, TCP, Destination port `80,443`.

O instalar.sh prepara tudo sozinho. A 1.ª preparação dos mapas (15 países) demora **várias horas** (2 CPUs).
Endereço do servidor: `https://<ip com hífenes>.sslip.io` (ex.: IP 1.2.3.4 → `https://1-2-3-4.sslip.io/status`).

## Hetzner (pago, teste de 1 mês, escolhido em 25/12/2026)
Máquina **CX43** (x86) ou **CAX31** (Arm64), as duas com 8 vCPU, 16 GB e 160 GB, **Ubuntu 24.04** (o site marca 26.04, trocar: só a 24.04 foi testada), IPv4 público ligado, sem cópias extra. Em **Cloud config** colar as mesmas 2 linhas do ponto 6.
Cobra por hora até **apagar** a máquina e o IPv4 (desligar não para a cobrança). Quando fica pronto, `https://<ip com hífenes>.sslip.io/medidas.txt` mostra tempo, disco e memória gastos.

## netcup VPS 8000 (pago, 1 mês, mundo inteiro, escolhido em 26/12/2026)
16 vCPU, 64 GB, 1 TB, x86, Ubuntu 24.04 com a partição grande. Não tem Cloud config: entrar por SSH e correr
`curl -fsSL https://raw.githubusercontent.com/aventorgo/aventor-mapas/main/servidor-rotas/mundo.sh | bash`
(confere a máquina, instala por trás e diz quando se pode fechar o computador; correr outra vez mostra em que ponto está).
Usa o planeta oficial do OpenStreetMap (~97 GB). Precisa de 800 GB livres. O contrato renova-se até ser cancelado, com 1 mês de aviso.

## Cópia das rotas prontas no GitHub (release `rotas-mundo`)
1. Na máquina, por SSH como root: `curl -fsSL https://raw.githubusercontent.com/aventorgo/aventor-mapas/main/servidor-rotas/copiar.sh | bash`
   (sem isso, o cron do dia 4 faz o mesmo). Está pronto quando `https://<ip com hífenes>.sslip.io/copia/lista.json` abre.
2. Actions → **Copiar rotas do servidor**: copia em partes de 1,9 GB, volta a baixar tudo e confere. Se falhar a meio, correr outra vez: só copia o que falta.
   A release só está completa quando a descrição dela diz "Conferida em".
3. Para usar noutra máquina, sem montar o mundo outra vez: `instalar.sh` com `PAISES=lu` e depois `restaurar.sh` (~110 GB livres).

## Ligar ao app
Pôr o endereço em `servidor/wrangler.toml` → `ROTAS_URL` e enviar para main (a Cloudflare publica sozinha).
O app lê `GET /v1/config` a cada 6 h; sem servidor (vazio, fora do ar, erro) usa o público como antes.

## Ficheiros
- `instalar.sh` – cloud-init: swap 8 GB, docker, osmium, Caddy (HTTPS Let's Encrypt grátis + CORS), portas 80/443, cron mensal.
- `atualizar.sh` – Geofabrik dos países do `pacotes.json` → um ficheiro → `scripts/pesos_camiao.py` → Valhalla 3.9.3 (o mesmo do servidor público)
  com países e fusos; limites: 50 pontos, 2 alternativas, formas até 16 000 pontos. Constrói ao lado e troca no fim. `PAISES=lu` = teste.
- `arrancar.sh` – Valhalla em 127.0.0.1:8002 (docker, reinicia sozinho; cron verifica a cada 10 min).
- Teste em máquina arm64 igual: Actions → **Teste servidor de rotas** (Luxemburgo por defeito).
- Registos na máquina: `/var/log/aventor-instalar.log`, `/var/log/aventor-atualizar.log`.

Dados © colaboradores do OpenStreetMap (ODbL).
