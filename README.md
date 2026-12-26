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

**Países de fora da Europa ocidental e das Américas grandes** (Ásia, África, Rússia, América Central, ilhas): `pacotes-mundo.json`, workflow **Mapas offline mundo** (dia 3 de cada mês), release `mapas-mundo`.
São dois grupos porque o GitHub aceita 256 combinações por trabalho e 1000 ficheiros por release. O `manifest.json` do app é um só e junta os dois. Não correr os dois workflows ao mesmo tempo: um ficheiro a ser trocado naquele instante sairia da lista.
Depois de mexer num dos `pacotes*.json`: `python3 scripts/gerar_workflow.py`.

Correr: **Actions → Mapas offline → Run workflow** (também corre no dia 1 de cada mês).
Os ficheiros ficam na release `mapas`. O app lê `https://github.com/<dono>/aventor-mapas/releases/download/mapas/manifest.json` (config.js `MAPS_URL`).

## Pontos e regras de camião (todas as semanas)

Workflow **Pontos OSM** (`.github/workflows/pontos.yml`, segundas 03:30 UTC): dos mesmos extratos Geofabrik tira só o que interessa a camiões
(postos, parques, radares, SOS, portagens, aduanas, pontes com peso, túneis ADR, proibições, `maxspeed:hgv`, `overtaking*`),
`scripts/pontos.py` faz quadrículas de 0,25° e `scripts/pontos_juntar.py` publica-as comprimidas no ramo **`dados`** (pasta `pontos/`, substituído a cada semana, sem histórico).
O app (`js/osmdados.js`) lê-as por `raw.githubusercontent.com` antes do Overpass público. Cópia por país na release `pontos`: país que falhe no download fica com os dados da semana anterior; no Run workflow pode-se refazer só alguns países (ex.: `italy,belgium`).

Dados © colaboradores do OpenStreetMap, licença ODbL (Geofabrik). Para mais regiões, acrescentar em `pacotes.json` e no workflow.
