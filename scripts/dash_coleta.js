// Coleta da DashSkins para o site do GitHub. Rodar em https://dashskins.gg/ no navegador do app do Claude no PC.
// Lê todas as facas e as armas da tabela config/armas.csv à venda na DashSkins, fica com o anúncio mais barato de cada item
// e devolve um texto compacto para gravar em data/dash.txt (o robô do GitHub junta com as outras lojas).
if (location.origin !== 'https://dashskins.gg') throw new Error('Abra https://dashskins.gg/ e rode de novo');
const RAW = 'https://raw.githubusercontent.com/LucasFinly/Painel-Skins/main/';
const pega = async (u) => { const r = await fetch(RAW + u + '?t=' + Date.now(), { cache: 'no-store' }); if (!r.ok) throw new Error(u + ': HTTP ' + r.status); return r; };
const nomes = (await (await pega('data/nomes.json')).json()).nomes;
const watch = new Set((await (await pega('data/watch.json')).json()).idx);
const FILT = (await (await pega('config/armas.csv')).text()).trim().split(/\r?\n/).slice(1)
  .map((l) => l.split(',').map((s) => s.trim())).filter((c) => c[0])
  .map(([a, lo, hi]) => [a, lo === '' || lo == null ? null : +lo, hi === '' || hi == null ? null : +hi]);
const IDX = new Map(nomes.map((n, i) => [n, i]));
const API = 'https://api.dashskins.gg/v1/';
const rate = (await (await fetch(API + 'rates/usd-brl')).json()).rate;
const best = new Map(); // nome sem fase -> [preço, float, adesivos, fase, steamUSD, arma]
function junta(i, arma) {
  if (!(i.priceBRL > 0)) return;
  const m = i.marketHashName.match(/^(.*\)) - (.+)$/);
  const nome = m ? m[1] : i.marketHashName, fase = m ? m[2] : '';
  const f = i.float != null ? +(+i.float).toFixed(3) : '', stk = Array.isArray(i.stickers) ? i.stickers.length : 0;
  const b = best.get(nome);
  if (!b || i.priceBRL < b[0]) best.set(nome, [i.priceBRL, f, stk, fase, i.steamPriceUSD || 0, arma]);
}
async function pagina(q, arma) {
  let cursor = null, n = 0;
  for (let p = 0; p < 120; p++) {
    const j = await (await fetch(API + 'item?pageSize=50&itemType=skin&sort=discount-desc' + q + (cursor ? '&cursorId=' + cursor : ''))).json();
    const page = j.page || [];
    for (const i of page) { n++; junta(i, arma); }
    cursor = j.cursorId;
    if (!cursor || !page.length) break;
    await new Promise((r) => setTimeout(r, 200));
  }
  return n;
}
const kTotal = await pagina('&category=Knives', '');
const kUnique = [...best.values()].filter((b) => !b[5]).length;
let wTotal = 0;
for (const [w, lo, hi] of FILT) wTotal += await pagina('&weapon=' + encodeURIComponent(w) + (lo != null ? '&minPriceBRL=' + lo : '') + (hi != null ? '&maxPriceBRL=' + hi : ''), w);
const wUnique = best.size - kUnique;
// Além dos itens que o robô pediu (watch), manda os que estão mais baratos que a Steam na própria DashSkins.
const ratio = (b) => (b[4] > 0 ? b[0] / (b[4] * rate) : 9);
const extra = new Set();
const facas = [...best].filter(([, b]) => !b[5]).sort((a, b) => ratio(a[1]) - ratio(b[1])).slice(0, 80);
for (const [n] of facas) extra.add(n);
for (const [w] of FILT) for (const [n] of [...best].filter(([, b]) => b[5] === w).sort((a, b) => ratio(a[1]) - ratio(b[1])).slice(0, 8)) extra.add(n);
const linhas = [];
for (const [n, b] of best) {
  const i = IDX.get(n);
  if (!(i != null && watch.has(i)) && !extra.has(n)) continue;
  linhas.push([i != null ? i : 'n:' + n, b[0], b[1], b[2], b[3]].join('\t'));
}
// Última linha: conferência (quantidade de linhas e soma dos preços em centavos), para o robô saber se o texto chegou inteiro.
const soma = linhas.reduce((a, l) => (a + Math.round(+l.split('\t')[1] * 100)) % 1000000007, 0);
['D1', new Date().toISOString(), rate, nomes.length, kTotal, kUnique, wTotal, wUnique].join('\t') + '\n' + linhas.join('\n') + '\n#fim\t' + linhas.length + '\t' + soma
