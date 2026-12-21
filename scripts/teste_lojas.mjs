// Teste 2: de onde tirar o preço da Steam sem a DashSkins.
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const N = 'M4A1-S | Nightmare (Field-Tested)';
const testes = [
  ['Steam priceoverview', 'https://steamcommunity.com/market/priceoverview/?appid=730&currency=7&market_hash_name=' + encodeURIComponent(N)],
  ['Steam busca facas', 'https://steamcommunity.com/market/search/render/?query=&start=0&count=100&search_descriptions=0&sort_column=price&sort_dir=asc&appid=730&category_730_Type%5B%5D=tag_CSGO_Type_Knife&norender=1'],
  ['Waxpeer completo', 'https://api.waxpeer.com/v1/prices?game=csgo'],
  ['CSFloat anúncios com chave', 'https://csfloat.com/api/v1/listings?market_hash_name=' + encodeURIComponent(N) + '&sort_by=lowest_price&limit=1&type=buy_now'],
];
for (const [nome, url] of testes) {
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json', ...(nome.includes('chave') && process.env.CSFLOAT_KEY ? { Authorization: process.env.CSFLOAT_KEY } : {}) } });
    const txt = await r.text();
    let resumo = txt.slice(0, 200).replace(/\s+/g, ' ');
    try {
      const j = JSON.parse(txt);
      if (nome === 'Waxpeer completo') { const it = (j.items || []).find(i => i.name === N); resumo = 'item de exemplo: ' + JSON.stringify(it); }
      else if (nome === 'Steam busca facas') resumo = 'total ' + j.total_count + ', primeiro: ' + JSON.stringify((j.results || [])[0] && { n: j.results[0].hash_name, p: j.results[0].sell_price, t: j.results[0].sell_price_text });
      else resumo = JSON.stringify(j).slice(0, 200);
    } catch {}
    console.log(`${r.ok ? 'OK  ' : 'FALHA'} ${nome}: HTTP ${r.status} — ${resumo}`);
  } catch (e) { console.log(`ERRO ${nome}: ${e.message}`); }
}
