// Robô do painel: roda no GitHub Actions de hora em hora, sem o PC e sem o Claude.
// Lê NeshaStore, Waxpeer (preço e preço da Steam), Market CSGO e CSFloat; junta com os preços da DashSkins
// que o Claude grava em data/dash.txt algumas vezes por dia; e gera data/facas.json e data/armas.json para o site.
import fs from 'node:fs';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const F = 1.06;                      // lojas em dólar: +3,5% de IOF e ~2,5% de taxa e spread
const N_FACAS = 100, N_POR_ARMA = 10; // quantos itens entram no painel
const DASH_MAX_H = 30;               // preço da DashSkins mais velho que isso não entra
const PATTERN = ['Case Hardened', 'Marble Fade', 'Fade'];
const WEAR = { 'Factory New': 'FN', 'Minimal Wear': 'MW', 'Field-Tested': 'FT', 'Well-Worn': 'WW', 'Battle-Scarred': 'BS' };
const KEY = (process.env.CSFLOAT_KEY || '').trim();
const now = Date.now(), iso = new Date(now).toISOString();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const r2 = (v) => (v == null ? null : Math.round(v * 100) / 100);
const pct = (a, b) => (a != null && b ? Math.round(1000 * (a / b - 1)) / 10 : null);
const readJ = (p, d) => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return d; } };
const slug = (s) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const status = { atualizado_em: iso, avisos: [] };

// Pedido com limite de tempo (uma conexão parada não pode segurar o robô) e novas tentativas em erro passageiro.
async function get(url, h = {}, tentativas = 4, espera = 3000) {
  let ultimo = null;
  for (let t = 0; t < tentativas; t++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json', ...h }, signal: AbortSignal.timeout(30000) });
      ultimo = r;
      if (r.status === 429 || r.status >= 500) { await sleep(espera * (t + 1)); continue; }
      return r;
    } catch { await sleep(2000); }
  }
  return ultimo;
}
async function json(url, h) {
  const r = await get(url, h);
  if (!r || !r.ok) throw new Error(url.split('?')[0] + ' -> ' + (r ? 'HTTP ' + r.status : 'sem resposta'));
  return r.json();
}

function parse(n) {
  const knife = n.startsWith('★');
  let s = n.replace(/^★ /, '');
  const st = s.includes('StatTrak™'); s = s.replace('StatTrak™ ', '');
  const sv = s.startsWith('Souvenir '); s = s.replace(/^Souvenir /, '');
  if (!s.includes(' | ')) return { knife, st, sv, item: s, skin: 'Vanilla', wear: null };
  const [item, rest] = s.split(' | ');
  const m = rest.match(/^(.+) \((.+)\)$/);
  return m ? { knife, st, sv, item, skin: m[1], wear: m[2] } : null;
}
const isKnife = (n) => n.startsWith('★') && !/Gloves|Hand Wraps/.test(n);
const semFase = (n) => n.replace(/\) - .+$/, ')');

// ---------- Tabela de armas (config/armas.csv) ----------
const FILT = fs.readFileSync('config/armas.csv', 'utf8').trim().split(/\r?\n/).slice(1)
  .map((l) => l.split(',').map((s) => s.trim())).filter((c) => c[0])
  .map(([a, lo, hi]) => [a, lo === '' || lo == null ? null : +lo, hi === '' || hi == null ? null : +hi]);
const ARMAS = new Map(FILT.map(([a, lo, hi]) => [a, [lo, hi]]));

// ---------- Dólar ----------
let rate = null;
for (const [url, pick] of [
  ['https://open.er-api.com/v6/latest/USD', (j) => j.rates && j.rates.BRL],
  ['https://api.frankfurter.app/latest?from=USD&to=BRL', (j) => j.rates && j.rates.BRL],
  ['https://economia.awesomeapi.com.br/json/last/USD-BRL', (j) => j.USDBRL && j.USDBRL.bid],
]) {
  try { const v = +pick(await json(url)); if (v > 2 && v < 20) { rate = v; status.fonte_dolar = url.split('/')[2]; break; } } catch {}
}
if (!rate) status.avisos.push('cotação do dólar indisponível, usei a da DashSkins');

// ---------- DashSkins (gravado pelo Claude em data/dash.txt) ----------
const nomesJ = readJ('data/nomes.json', { nomes: [] });
const nomes = nomesJ.nomes;
const dmap = new Map();
let dash = null;
try {
  const linhas = fs.readFileSync('data/dash.txt', 'utf8').trim().split(/\r?\n/);
  const h = linhas[0].split('\t');
  if (h[0] === 'D1') {
    dash = { at: h[1], rate: +h[2], kTotal: +h[4], kUnique: +h[5], wTotal: +h[6], wUnique: +h[7] };
    const fim = linhas[linhas.length - 1].split('\t'), corpo = linhas.slice(1).filter((l) => !l.startsWith('#'));
    const soma = corpo.reduce((a, l) => (a + Math.round(+l.split('\t')[1] * 100)) % 1000000007, 0);
    if (fim[0] !== '#fim' || +fim[1] !== corpo.length || +fim[2] !== soma) { status.avisos.push('data/dash.txt chegou incompleto ou alterado, DashSkins ficou de fora'); dash.at = '1970-01-01T00:00:00Z'; }
    for (const l of corpo) {
      const [a, p, f, stk, ph] = l.split('\t');
      const nome = a.startsWith('n:') ? a.slice(2) : nomes[+a];
      if (nome && +p > 0) dmap.set(nome, { p: +p, f: f === '' || f == null ? null : +f, stk: +stk || 0, ph: ph || '' });
    }
  }
} catch {}
const dashH = dash ? (now - Date.parse(dash.at)) / 36e5 : Infinity;
const dashOk = dashH <= DASH_MAX_H;
if (!dashOk) { dmap.clear(); status.avisos.push(dash ? 'preços da DashSkins velhos (' + Math.round(dashH) + ' h), ficaram de fora' : 'ainda sem preços da DashSkins'); }
if (!rate) rate = (dash && dash.rate) || 5.6;
status.dolar = rate; status.dash_at = dashOk ? dash.at : null; status.dash_itens = dmap.size;

// ---------- Waxpeer: menor preço e preço da Steam de todas as skins ----------
const wax = new Map();
const FASE_WAX = /\| (Gamma Doppler|Doppler) (Phase \d|Ruby|Sapphire|Black Pearl|Emerald) \(/;
for (const i of (await json('https://api.waxpeer.com/v1/prices?game=csgo')).items || []) {
  let b = semFase(i.name), ph = '';
  const m = b.match(FASE_WAX);
  if (m) { ph = m[2]; b = b.replace(FASE_WAX, '| ' + m[1] + ' ('); }
  const variante = b !== i.name;
  const min = i.min > 0 ? i.min / 1000 : null, steam = i.steam_price > 0 && !variante ? i.steam_price / 1000 : null;
  const w = wax.get(b);
  if (!w) wax.set(b, { min, ph: min != null ? ph : '', n: i.count || 0, steam });
  else {
    if (min != null && (w.min == null || min < w.min)) { w.min = min; w.ph = ph; }
    w.n += i.count || 0;
    if (steam) w.steam = steam;
  }
}
status.waxpeer = wax.size;

// ---------- Market CSGO ----------
const tm = new Map();
for (const i of (await json('https://market.csgo.com/api/v2/prices/USD.json')).items || []) { const p = +i.price; if (p > 0) tm.set(i.market_hash_name, [p, +i.volume || 0]); }
status.market = tm.size;

// ---------- NeshaStore ----------
const NT = { 'AWP': 1, 'AK-47': 2, 'M4A4': 3, 'M4A1-S': 4, 'UMP-45': 5, 'USP-S': 6, 'Glock-18': 7, 'Five-SeveN': 8, 'P2000': 9, 'P250': 10, 'Tec-9': 11, 'CZ75-Auto': 12, 'Desert Eagle': 13, 'FAMAS': 14, 'Galil AR': 15, 'MAC-10': 16, 'MP7': 17, 'MP9': 18, 'P90': 19, 'SSG 08': 20,
  'PP-Bizon': 37, 'R8 Revolver': 39, 'Sawed-Off': 40, 'XM1014': 41, 'Dual Berettas': 42, 'AUG': 43, 'MAG-7': 44, 'G3SG1': 45, 'SCAR-20': 46, 'Nova': 47, 'SG 553': 48, 'Negev': 49, 'M249': 50, 'MP5-SD': 55 };
const PIST = ['USP-S', 'Glock-18', 'Five-SeveN', 'P2000', 'P250', 'Tec-9', 'CZ75-Auto', 'Desert Eagle', 'R8 Revolver', 'Dual Berettas'];
const SMG = ['UMP-45', 'MAC-10', 'MP7', 'MP9', 'P90', 'PP-Bizon', 'MP5-SD'];
const pasta = (w) => PIST.includes(w) ? 'pistolas' : SMG.includes(w) ? 'submetralhadoras' : ['Sawed-Off', 'XM1014', 'MAG-7', 'Nova'].includes(w) ? 'escopetas' : ['Negev', 'M249'].includes(w) ? 'metralhadoras' : 'rifles';
const nesha = new Map();
let nNeshaK = 0, nNeshaW = 0;
function addNesha(i, path) {
  const k = i.marketHashName, p = +i.price;
  if (!(p > 0)) return;
  const lock = i.tradelockExpiration ? Math.max(0, Math.ceil((new Date(i.tradelockExpiration) - now) / 864e5)) : 0;
  const v = { p, f: i.float ? Math.round(+i.float * 1e4) / 1e4 : null, lock, n: 1, path, ph: (i.phase && i.phase.phase) || '', stk: (i.stickers || []).length };
  const o = nesha.get(k);
  if (!o) nesha.set(k, v); else { v.n = o.n + 1; if (p < o.p) nesha.set(k, v); else o.n++; }
}
try {
  for (const cat of [1, 3]) {
    for (let p = 1; p <= 120; p++) {
      const j = await json('https://api.neshastore.com/items?orderBy%5B%5D=2&tradeLocked=true&limit=48&category=' + cat + '&page=' + p);
      const items = j.items || [];
      for (const i of items) if (isKnife(i.marketHashName)) { nNeshaK++; addNesha(i, 'facas/' + i.slugType + '/' + i.slug); }
      if (!(j.meta?.hasNext ?? j.meta?.meta?.hasNext) || !items.length || +items[items.length - 1].price < 150) break;
      await sleep(150);
    }
  }
  for (const [w, lo, hi] of FILT) {
    const t = NT[w]; if (!t) continue;
    for (let p = 1; p <= 30; p++) {
      const j = await json('https://api.neshastore.com/items?orderBy%5B%5D=1&tradeLocked=true&limit=48&page=' + p + '&types%5B%5D=' + t);
      let stop = false;
      for (const i of j.items || []) {
        const pr = +i.price;
        if (hi != null && pr > hi) { stop = true; break; }
        if ((lo != null && pr < lo) || i.weaponType !== w) continue;
        nNeshaW++; addNesha(i, pasta(w) + '/' + i.slugType + '/' + i.slug);
      }
      if (stop || !(j.meta?.hasNext)) break;
      await sleep(150);
    }
  }
} catch (e) { status.avisos.push('NeshaStore: ' + e.message); }
status.nesha_facas = nNeshaK; status.nesha_armas = nNeshaW;

// ---------- Quem entra no painel ----------
const steamBRL = (n) => { const w = wax.get(n); return w && w.steam ? r2(w.steam * rate) : null; };
function ofertas(n) {
  const o = [], d = dmap.get(n), ne = nesha.get(n), w = wax.get(n), t = tm.get(n);
  if (d) o.push(['DashSkins', d.p]);
  if (ne) o.push(['NeshaStore', ne.p]);
  if (w && w.min) o.push(['Waxpeer', r2(w.min * rate * F)]);
  if (t) o.push(['Market CSGO', r2(t[0] * rate * F)]);
  return o;
}
function candidato(n, faixa) {
  const st = steamBRL(n); if (!st) return null;
  const o = ofertas(n); if (!o.length) return null;
  const b = o.reduce((a, c) => (c[1] < a[1] ? c : a));
  if (faixa) { const [lo, hi] = faixa; if ((lo != null && b[1] < lo) || (hi != null && b[1] > hi)) return null; }
  const r = b[1] / st;
  if (r < 0.45) return null; // mais de 55% abaixo da Steam quase sempre é preço da Steam errado
  return { n, r };
}
const todos = new Set([...wax.keys(), ...nesha.keys(), ...dmap.keys(), ...tm.keys()]);
const facasC = [], armasC = new Map(FILT.map(([a]) => [a, []]));
for (const n of todos) {
  if (isKnife(n)) { const c = candidato(n); if (c) facasC.push(c); continue; }
  if (n.startsWith('★')) continue;
  const p = parse(n); if (!p || !ARMAS.has(p.item)) continue;
  const c = candidato(n, ARMAS.get(p.item)); if (c) armasC.get(p.item).push(c);
}
facasC.sort((a, b) => a.r - b.r);
for (const l of armasC.values()) l.sort((a, b) => a.r - b.r);
const preF = facasC.slice(0, N_FACAS * 2.5).map((c) => c.n);
const preA = [...armasC.values()].flatMap((l) => l.slice(0, N_POR_ARMA * 2.5).map((c) => c.n));

// ---------- CSFloat: histórico de vendas (guardado 20 h) e anúncio mais barato ----------
const cache = readJ('data/cache_hist.json', {});
for (const k of Object.keys(cache)) if (!(now - cache[k].t < 3 * 864e5)) delete cache[k];
const DAY = 864e5;
const wavg = (h, a, b) => {
  const v = []; let c = 0;
  for (const d of h) { const age = (now - Date.parse(d.day)) / DAY; if (age >= a && age < b && d.count > 0) { v.push([d.avg_price, d.count]); c += d.count; } }
  if (!c) return [null, 0];
  v.sort((x, y) => x[0] - y[0]); let acc = 0;
  for (const [p, k] of v) { acc += k; if (acc >= c / 2) return [p / 100, c]; }
  return [v[v.length - 1][0] / 100, c];
};
const csf = new Map();
let csfHist = 0, csfList = 0, csfErr = null;
// A CSFloat limita pedidos: se ela começar a recusar (429) ou o tempo acabar, o robô usa o histórico guardado (até 3 dias) e segue.
const CSF_ATE = Date.now() + 8 * 60e3;
let csf429 = 0, csfParou = false;
async function historico(n) {
  let h = cache[n];
  if (!(h && now - h.t < 20 * 36e5) && !csfParou) {
    if (Date.now() > CSF_ATE || csf429 >= 8) { csfParou = true; return h || null; }
    const r = await get('https://csfloat.com/api/v1/history/' + encodeURIComponent(n) + '/graph', {}, 2, 2000);
    if (r && r.status === 429) csf429++; else csf429 = 0;
    if (r && r.ok) {
      const arr = await r.json();
      if (Array.isArray(arr)) {
        let [fair, k] = wavg(arr, 0, 7.5), win = 7;
        if (k < 3) { [fair, k] = wavg(arr, 0, 30.5); win = 30; }
        const [p30] = wavg(arr, 27.5, 42.5), [p1y] = wavg(arr, 350, 381);
        h = cache[n] = { t: now, fair, n: k, win, p30, p1y }; csfHist++;
      }
    }
    await sleep(350);
  }
  return h || null;
}
for (const n of [...preF, ...preA]) await historico(n);
// Só entra quem vendeu pelo menos 3 vezes na CSFloat (7 ou 30 dias) e cujo preço da Steam bate com as vendas reais.
const vende = (n) => { const h = cache[n]; if (!h || !h.fair || h.n < 3) return false; const s = steamBRL(n) / rate; return !(s && (h.fair > 1.5 * s || h.fair < 0.4 * s)); };
const selF = preF.filter(vende).slice(0, N_FACAS);
const selA = [];
for (const [a] of FILT) selA.push(...preA.filter((n) => parse(n).item === a && vende(n)).slice(0, N_POR_ARMA));
for (const n of [...selF, ...selA]) {
  const h = cache[n] || null;
  let lst = null;
  if (KEY && !csfParou && Date.now() < CSF_ATE + 4 * 60e3) {
    const r = await get('https://csfloat.com/api/v1/listings?market_hash_name=' + encodeURIComponent(n) + '&sort_by=lowest_price&limit=1&type=buy_now', { Authorization: KEY }, 2, 2000);
    if (r && r.ok) { const j = await r.json(); const l = (Array.isArray(j) ? j : (j.data || []))[0]; if (l) { lst = [l.price / 100, l.item && l.item.float_value != null ? Math.round(l.item.float_value * 1e4) / 1e4 : null]; csfList++; } }
    else if (r) csfErr = 'HTTP ' + r.status;
    await sleep(350);
  }
  csf.set(n, { h: h || null, lst });
}
status.csfloat = { historicos_novos: csfHist, anuncios: csfList, chave: KEY ? 'sim' : 'não', erro: csfErr, parou_por_limite: csfParou };
if (csfParou) status.avisos.push('a CSFloat limitou os pedidos: usei o histórico guardado');
if (!KEY) status.avisos.push('sem chave da CSFloat: a coluna CSFloat fica vazia');
else if (csfErr && !csfList) status.avisos.push('a chave da CSFloat não funcionou (' + csfErr + ')');

// ---------- Linhas do painel ----------
function linha(n, kind) {
  const p = parse(n), armas = kind === 'armas';
  const d = dmap.get(n), ne = nesha.get(n), w = wax.get(n), t = tm.get(n), c = csf.get(n) || {};
  const o = ofertas(n);
  const csfBRL = c.lst ? r2(c.lst[0] * rate * F) : null;
  if (csfBRL) o.push(['CSFloat', csfBRL]);
  const [onde, melhor] = o.reduce((a, b) => (b[1] < a[1] ? b : a));
  const steam = steamBRL(n), h = c.h || {};
  const justo = h.fair ? r2(h.fair * rate) : null, fairN = h.n || 0;
  const steamUSD = steam / rate;
  const incerto = !!(h.fair && steamUSD && (h.fair > 1.5 * steamUSD || h.fair < 0.4 * steamUSD));
  const v30 = h.fair && h.p30 ? pct(h.fair, h.p30) : null, v1y = h.fair && h.p1y ? pct(h.fair, h.p1y) : null;
  const pattern = PATTERN.some((x) => p.skin.includes(x));
  const temFase = /Doppler/.test(p.skin);
  const fase = onde === 'DashSkins' ? d?.ph : onde === 'NeshaStore' ? ne?.ph : onde === 'Waxpeer' ? w?.ph : '';
  const avisos = [];
  if (fairN < 5) avisos.push('poucas vendas (' + fairN + ')');
  if (incerto) avisos.push('preço justo fora da curva, confira');
  if (temFase && !fase) avisos.push('a fase varia, confira no anúncio');
  if (pattern) avisos.push('preço depende do padrão');
  if (onde === 'NeshaStore' && ne && ne.lock > 0) avisos.push('NeshaStore: trava ' + ne.lock + ' dia(s)');
  const stk = onde === 'DashSkins' ? d?.stk : onde === 'NeshaStore' ? ne?.stk : 0;
  if (armas && stk) avisos.push('tem ' + stk + ' adesivo(s), que podem valer mais');
  if (p.sv) avisos.push('Souvenir');
  const caindo = v30 != null && v30 <= -15;
  if (caindo) avisos.push('preço caindo: ' + String(v30).replace('.', ',') + '% em 30 dias');
  const busca = encodeURIComponent(n);
  const buscaDash = temFase ? n.replace(/ \([^)]*\)$/, '') : n;
  const links = {
    DashSkins: 'https://dashskins.gg/?partialMarketHashName=' + encodeURIComponent(buscaDash) + '&sort=price-asc',
    NeshaStore: ne ? 'https://neshastore.com/csgo/' + ne.path : 'https://neshastore.com/?q=' + encodeURIComponent(p.item.replace(' Knife', '') + (p.skin === 'Vanilla' ? '' : ' ' + p.skin)),
    CSFloat: 'https://csfloat.com/search?market_hash_name=' + busca + '&sort_by=lowest_price&type=buy_now',
    Waxpeer: 'https://waxpeer.com/?search=' + busca,
    'Market CSGO': 'https://market.csgo.com/en/?search=' + busca,
  };
  const nome = (p.st ? 'StatTrak™ ' : p.sv ? 'Souvenir ' : '') + p.item + (p.skin === 'Vanilla' ? '' : ' | ' + p.skin + (fase ? ' (' + fase + ')' : ''));
  const faixa = armas ? ARMAS.get(p.item) : null;
  return {
    id: slug(n), mhn: n, nome, faca: p.item, arma: armas ? p.item : undefined,
    skin: p.skin + (fase ? ' (' + fase + ')' : ''), desgaste: WEAR[p.wear] || 'Vanilla', stattrak: p.st ? 'sim' : 'não',
    float: d ? d.f : null,
    dash_brl: d ? d.p : null, steam_brl: steam,
    nesha_brl: ne ? ne.p : null, nesha_float: ne ? ne.f : null, nesha_trava_dias: ne ? ne.lock : null,
    nesha_obs: ne ? 'float ' + (ne.f ?? '?') + (ne.lock ? ', trava ' + ne.lock + ' dia(s)' : ', trocável') : 'não tem na NeshaStore',
    csf_brl: csfBRL, csf_float: c.lst ? c.lst[1] : null,
    wax_brl: w && w.min ? r2(w.min * rate * F) : null, wax_n: w ? w.n : null,
    tm_brl: t ? r2(t[0] * rate * F) : null, tm_n: t ? t[1] : null,
    melhor_onde: onde, melhor_brl: melhor, fora_dash: onde !== 'DashSkins', dash_vs_melhor_pct: d ? pct(d.p, melhor) : null,
    preco_justo_brl: justo, vendas_csfloat: fairN, janela_dias: h.win || null,
    var_30d: v30, var_1y: v1y,
    tendencia: v30 == null ? 'Sem dado' : v30 > 3 ? 'Valorizando' : v30 < -3 ? 'Desvalorizando' : 'Estável',
    avisos: avisos.join(', '),
    destaque_ok: !!(justo && fairN >= 5 && !pattern && !incerto && !caindo && (!armas || melhor >= 5)),
    melhor_link: links[onde], link_dash: links.DashSkins, link_nesha: links.NeshaStore, link_csf: links.CSFloat, link_wax: links.Waxpeer, link_tm: links['Market CSGO'],
    link_steam: 'https://steamcommunity.com/market/listings/730/' + busca,
    faixa_min: faixa ? faixa[0] : undefined, faixa_max: faixa ? faixa[1] : undefined,
    dolar: rate, atualizado_em: iso, dash_at: dashOk ? dash.at : null,
    total_anuncios_dash: dashOk ? (armas ? dash.wTotal : dash.kTotal) : null,
    itens_unicos_dash: dashOk ? (armas ? dash.wUnique : dash.kUnique) : null,
    facas_nesha: armas ? nNeshaW : nNeshaK,
  };
}
const facas = selF.map((n) => linha(n, 'facas'));
const armas = selA.map((n) => linha(n, 'armas'));
const meta = { atualizado_em: iso, dolar: rate, dash_at: status.dash_at, armas: FILT };
fs.mkdirSync('data', { recursive: true });
fs.writeFileSync('data/facas.json', JSON.stringify({ rows: facas, meta }));
fs.writeFileSync('data/armas.json', JSON.stringify({ rows: armas, meta }));
fs.writeFileSync('data/cache_hist.json', JSON.stringify(cache));
// Preços das outras lojas para todas as facas e armas da tabela: o site usa quando você atualiza a DashSkins pelo favorito
// e aparece um item barato lá que não estava na lista. Formato: nome -> [Steam, Waxpeer, Market CSGO, NeshaStore, caminho na NeshaStore]
const precos = {};
for (const n of todos) {
  const faca = isKnife(n);
  if (!faca) { if (n.startsWith('★')) continue; const p = parse(n); if (!p || !ARMAS.has(p.item)) continue; }
  const st = steamBRL(n); if (!st) continue;
  const w = wax.get(n), t = tm.get(n), ne = nesha.get(n);
  const hc = cache[n], v30 = hc && hc.fair && hc.p30 ? pct(hc.fair, hc.p30) : null;
  precos[n] = [st, w && w.min ? r2(w.min * rate * F) : 0, t ? r2(t[0] * rate * F) : 0, ne ? ne.p : 0, ne ? ne.path : '', v30, ne ? ne.lock : 0];
}
fs.writeFileSync('data/precos.json', JSON.stringify({ atualizado_em: iso, rate, itens: precos }));

// Lista de nomes (só cresce, para os números do data/dash.txt continuarem valendo) e itens que a DashSkins deve informar.
const idx = new Map(nomes.map((n, i) => [n, i]));
const addNome = (n) => { if (!idx.has(n)) { idx.set(n, nomes.length); nomes.push(n); } return idx.get(n); };
for (const c of facasC) addNome(c.n);
for (const l of armasC.values()) for (const c of l) addNome(c.n);
const watch = new Set([...selF, ...selA, ...preF, ...preA].map(addNome));
fs.writeFileSync('data/nomes.json', JSON.stringify({ v: 1, nomes }));
fs.writeFileSync('data/watch.json', JSON.stringify({ atualizado_em: iso, idx: [...watch].sort((a, b) => a - b) }));

const onde = (rows) => rows.reduce((m, r) => ((m[r.melhor_onde] = (m[r.melhor_onde] || 0) + 1), m), {});
Object.assign(status, { facas: facas.length, armas: armas.length, onde_facas: onde(facas), onde_armas: onde(armas) });
fs.writeFileSync('data/status.json', JSON.stringify(status, null, 1));
console.log(JSON.stringify(status, null, 1));
const top = (rows) => rows.filter((r) => r.destaque_ok).sort((a, b) => a.melhor_brl / a.steam_brl - b.melhor_brl / b.steam_brl)[0];
for (const [k, rows] of [['faca', facas], ['arma', armas]]) { const t = top(rows); if (t) console.log('Destaque ' + k + ': ' + t.nome + ' ' + t.desgaste + ' | ' + t.melhor_onde + ' R$ ' + t.melhor_brl + ' | Steam R$ ' + t.steam_brl + ' | ' + pct(t.melhor_brl, t.steam_brl) + '%'); }
