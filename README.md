# AVENTOR – mapas offline grátis

Este repositório prepara, com o GitHub Actions (grátis), os mapas que o app AVENTOR baixa para usar sem internet:

Um pacote **por país** (pacotes.json: pt, es, fr, it, de, be, nl, lu, ch, at, gb, ie, dk, pl, cz). Para cada país `<id>`:

| Ficheiro | Para quê | Feito com |
|---|---|---|
| `<id>-rota.tar` | rota de camião no telemóvel (o país + 20 km dos vizinhos) | Valhalla 3.6.3 (o mesmo motor do app) |
| `<id>-mapa.pmtiles` | mapa do país | Planetiler (esquema OpenMapTiles), `--polygon` do país |
| `<id>-busca.sqlite` | busca de moradas/empresas e pontos na rota | `scripts/busca.py` |
| `<id>-info.json` | contorno do país e passagens de fronteira (o app junta as rotas de dois países sem internet) | `scripts/fronteiras.py` |
| `base.zip` | estilos, letras e símbolos do mapa | `scripts/base.py` |
| `manifest.json` | lista que o app lê | `scripts/manifest.py` |

Passos: `dados` (baixa os países da Geofabrik e corta 20 km dos vizinhos, `scripts/preparar.py`) → `pais` (rota e mapa de cada país em paralelo) → `lista`.
O workflow é gerado por `scripts/gerar_workflow.py` a partir de `pacotes.json`.

Correr: **Actions → Mapas offline → Run workflow** (também corre no dia 1 de cada mês).
Os ficheiros ficam na release `mapas`. O app lê `https://github.com/<dono>/aventor-mapas/releases/download/mapas/manifest.json` (config.js `MAPS_URL`).

Dados © colaboradores do OpenStreetMap, licença ODbL (Geofabrik). Para mais regiões, acrescentar em `pacotes.json` e no workflow.
