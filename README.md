# Empresas da Europa, para a busca por nome do AVENTOR

Gerado a partir do Overture Maps, tema Places, versão 2026-12-16.0 (3,9 milhões de lugares). Ramo só de dados: sem histórico, substituído inteiro a cada versão.

- `index.json.gz`: versão, palavras muito comuns, lista das folhas e das folhas partidas por país.
- `n/<começo da palavra>.gz`: nome, rua, código postal, localidade, país, longitude, latitude, tipo (separados por tab).
- `palavras.gz`: palavras que aparecem em 3 ou mais lugares, para corrigir erros de digitação.
- `feito-por/`: `get.py` (baixa), `sel.py` (escolhe), `indice.py` (faz as folhas).

## Fontes e licenças

© Overture Maps Foundation, overturemaps.org. Fontes e licenças de cada uma: https://docs.overturemaps.org/attribution/
Meta, Microsoft, Uberall, PinMeTo e outras: CDLA Permissive 2.0. Foursquare: Apache 2.0. AllThePlaces: CC0 1.0.
Os dados foram alterados: escolha de categorias, retirada de repetidos e novo formato.
