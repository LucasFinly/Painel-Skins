# Painel de skins

Site que compara o preço de facas e armas de CS2 entre DashSkins, NeshaStore, CSFloat, Waxpeer e Market CSGO e com o preço da Steam.

- **De hora em hora (9h às 23h):** o GitHub Actions roda `scripts/coletar.mjs`, que lê NeshaStore, Waxpeer, Market CSGO e CSFloat, gera `data/facas.json` e `data/armas.json` e publica o site no GitHub Pages.
- **DashSkins:** ela bloqueia robôs em servidor, então o Claude lê os preços dela algumas vezes por dia (no navegador do app no PC) com `scripts/dash_coleta.js` e grava em `data/dash.txt`.
- **Armas:** edite `config/armas.csv` (uma arma por linha: nome, preço mínimo, preço máximo).
- **CSFloat:** precisa de uma chave de API da CSFloat no segredo `CSFLOAT_KEY` (Settings → Secrets and variables → Actions).
