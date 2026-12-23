// Favorito "Atualizar Dash": roda na página da DashSkins, no seu navegador, lê os preços de lá
// (todas as facas e as armas de config/armas.csv) e volta para o painel com eles. Não precisa de login nem gasta nada.
(async () => {
  const SITE = 'https://lucasfinly.github.io/Painel-Skins/';
  if (location.hostname !== 'dashskins.gg') { location.href = 'https://dashskins.gg/'; return; }
  if (window.__painelDash) return;
  window.__painelDash = true;
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;z-index:2147483647;top:16px;right:16px;max-width:340px;padding:14px 16px;border-radius:10px;background:#1f1e1d;color:#f1efe8;font:14px/1.45 system-ui,-apple-system,Segoe UI,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.45)';
  const msg = (t) => { box.textContent = 'Painel de skins: ' + t; };
  document.body.appendChild(box);
  msg('lendo os preços da DashSkins…');
  try {
    const csv = await (await fetch(SITE + 'config/armas.csv?t=' + Date.now(), { cache: 'no-store' })).text();
    const FILT = csv.trim().split(/\r?\n/).slice(1).map((l) => l.split(',').map((x) => x.trim())).filter((c) => c[0])
      .map(([a, lo, hi]) => [a, lo === '' || lo == null ? null : +lo, hi === '' || hi == null ? null : +hi]);
    const API = 'https://api.dashskins.gg/v1/';
    const rate = (await (await fetch(API + 'rates/usd-brl')).json()).rate;
    const itens = {};
    let lidos = 0;
    const junta = (i, arma) => {
      if (!(i.priceBRL > 0)) return;
      const m = i.marketHashName.match(/^(.*\)) - (.+)$/);
      const nome = m ? m[1] : i.marketHashName, fase = m ? m[2] : '';
      const f = i.float != null ? +(+i.float).toFixed(3) : '', stk = Array.isArray(i.stickers) ? i.stickers.length : 0;
      const b = itens[nome];
      if (!b || i.priceBRL < b[0]) itens[nome] = [i.priceBRL, f, stk, fase, i.steamPriceUSD || 0, arma];
    };
    async function pagina(q, arma) {
      let cursor = null, n = 0;
      for (let p = 0; p < 120; p++) {
        const url = API + 'item?pageSize=50&itemType=skin&sort=discount-desc' + q + (cursor ? '&cursorId=' + cursor : '');
        let j = null, erro = null;
        for (let t = 0; t < 4 && !j; t++) {
          try { const r = await fetch(url); if (r.ok) j = await r.json(); else erro = 'a DashSkins respondeu ' + r.status; }
          catch (e) { erro = e.message; }
          if (!j) await new Promise((z) => setTimeout(z, 1500 * (t + 1)));
        }
        if (!j) throw new Error(erro || 'sem resposta');
        const page = j.page || [];
        for (const i of page) { n++; lidos++; junta(i, arma); }
        msg('lendo os preços da DashSkins… ' + lidos + ' anúncios');
        cursor = j.cursorId;
        if (!cursor || !page.length) break;
        await new Promise((z) => setTimeout(z, 150));
      }
      return n;
    }
    const kTotal = await pagina('&category=Knives', '');
    const kUnique = Object.values(itens).filter((b) => !b[5]).length;
    let wTotal = 0;
    for (const [w, lo, hi] of FILT) wTotal += await pagina('&weapon=' + encodeURIComponent(w) + (lo != null ? '&minPriceBRL=' + lo : '') + (hi != null ? '&maxPriceBRL=' + hi : ''), w);
    const wUnique = Object.keys(itens).length - kUnique;
    msg('pronto, ' + lidos + ' anúncios. Voltando para o painel…');
    const json = JSON.stringify({ v: 1, at: new Date().toISOString(), rate, kTotal, kUnique, wTotal, wUnique, itens });
    // Leva os dados de dois jeitos: compactados no endereço (funciona em qualquer navegador) e em window.name (reserva).
    let hash = 'dash';
    try {
      const z = new Uint8Array(await new Response(new Blob([json]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
      let bin = '';
      for (let i = 0; i < z.length; i += 0x8000) bin += String.fromCharCode.apply(null, z.subarray(i, i + 0x8000));
      hash = 'dashz=' + btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    } catch (e) {}
    try { window.name = 'PAINELDASH1' + json; } catch (e) {}
    location.href = SITE + '?t=' + Date.now() + '#' + hash;
  } catch (e) {
    msg('não deu para ler a DashSkins (' + e.message + '). Recarregue a página e clique no favorito de novo.');
    window.__painelDash = false;
  }
})();
