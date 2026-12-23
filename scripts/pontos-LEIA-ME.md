# AVENTOR – pontos e regras de camião (ramo `dados`)

Feito todas as segundas-feiras pelo workflow **Pontos OSM** (`.github/workflows/pontos.yml`, ramo `main`). Não editar à mão: cada publicação substitui este ramo inteiro.

- `pontos/index.json` – data, países, lista de quadrículas e contorno da zona coberta (`cov`).
- `pontos/t/<tx>_<ty>.json.gz` – quadrícula de 0,25° (tx = floor(lon×4), ty = floor(lat×4)); cada linha `["n"|"w", id, lon, lat, {etiquetas}, [geometria da via]]`.

Desde 23/12/2026 inclui as vias com placa de altura, largura, comprimento, eixo ou peso (também fora de pontes), usadas pela rota segura do app (`js/rotasegura.js`).

Testar sem publicar: correr o workflow a partir de outro ramo; o resultado vai para o ramo `dados-teste`.

Lido pelo app em `js/osmdados.js` (antes do Overpass público). Dados © colaboradores do OpenStreetMap, licença ODbL 1.0 (https://www.openstreetmap.org/copyright), extratos Geofabrik. Base de dados derivada sob ODbL.
