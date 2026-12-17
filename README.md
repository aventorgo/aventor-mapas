# AVENTOR – mapas offline grátis

Este repositório prepara, com o GitHub Actions (grátis), os mapas que o app AVENTOR baixa para usar sem internet:

| Ficheiro | Para quê | Feito com |
|---|---|---|
| `iberia-rota.tar` | rota de camião no telemóvel | Valhalla 3.6.3 (o mesmo motor do app) |
| `iberia-mapa.pmtiles` | mapa | Planetiler (esquema OpenMapTiles) |
| `iberia-busca.sqlite` | busca de moradas/empresas e pontos na rota | `scripts/busca.py` |
| `base.zip` | estilos, letras e símbolos do mapa | `scripts/base.py` |
| `manifest.json` | lista que o app lê | `scripts/manifest.py` |

Correr: **Actions → Mapas offline → Run workflow** (também corre no dia 1 de cada mês).
Os ficheiros ficam na release `mapas`. O app lê `https://github.com/<dono>/aventor-mapas/releases/download/mapas/manifest.json` (config.js `MAPS_URL`).

Dados © colaboradores do OpenStreetMap, licença ODbL (Geofabrik). Para mais regiões, acrescentar em `pacotes.json` e no workflow.
