// Teste: as lojas respondem quando o pedido vem dos servidores do GitHub?
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const testes = [
  ['DashSkins cotação', 'https://api.dashskins.gg/v1/rates/usd-brl', { Origin: 'https://dashskins.gg', Referer: 'https://dashskins.gg/' }],
  ['DashSkins facas', 'https://api.dashskins.gg/v1/item?pageSize=5&category=Knives&itemType=skin&sort=discount-desc', { Origin: 'https://dashskins.gg', Referer: 'https://dashskins.gg/' }],
  ['NeshaStore', 'https://api.neshastore.com/items?orderBy%5B%5D=2&tradeLocked=true&limit=5&category=1&page=1', { Origin: 'https://neshastore.com', Referer: 'https://neshastore.com/' }],
  ['Market CSGO', 'https://market.csgo.com/api/v2/prices/USD.json', {}],
  ['Waxpeer', 'https://api.waxpeer.com/v1/prices?game=csgo&minified=1', {}],
  ['CSFloat histórico', 'https://csfloat.com/api/v1/history/' + encodeURIComponent('M4A1-S | Nightmare (Field-Tested)') + '/graph', {}],
  ['CSFloat anúncios', 'https://csfloat.com/api/v1/listings?market_hash_name=' + encodeURIComponent('M4A1-S | Nightmare (Field-Tested)') + '&sort_by=lowest_price&limit=1&type=buy_now', process.env.CSFLOAT_KEY ? { Authorization: process.env.CSFLOAT_KEY } : {}],
];
for (const [nome, url, h] of testes) {
  const t0 = Date.now();
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json', ...h } });
    const txt = await r.text();
    let resumo = txt.slice(0, 160).replace(/\s+/g, ' ');
    try { const j = JSON.parse(txt); resumo = Array.isArray(j) ? 'lista com ' + j.length + ' itens' : 'JSON com chaves: ' + Object.keys(j).slice(0, 6).join(', ') + (j.page ? ' | page ' + j.page.length : '') + (j.items ? ' | items ' + j.items.length : ''); } catch {}
    console.log(`${r.ok ? 'OK  ' : 'FALHA'} ${nome}: HTTP ${r.status}, ${txt.length} bytes, ${Date.now() - t0} ms — ${resumo}`);
  } catch (e) { console.log(`ERRO ${nome}: ${e.message}`); }
}
