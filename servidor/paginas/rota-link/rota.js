/* AVENTOR – caminho pelas estradas na página "Criar minha rota". É só uma prévia: os pontos vão para o app, que calcula com o veículo do motorista.
   Mesmo jeito de js/simula.js do app: ponto solto procura a estrada principal, e viagem com mais de 1.400 km em linha reta vai por trechos. */
'use strict';
const Rota = (() => {
  const PUB = 'https://valhalla1.openstreetmap.de', R = Math.PI / 180, LIM = 1400; let CFG = { tipo: 'truck', rotas: '' }, fila = Promise.resolve(), ult = 0;
  const dist = (a, b) => { const x = (b[0] - a[0]) * Math.cos((a[1] + b[1]) / 2 * R), y = b[1] - a[1]; return Math.hypot(x, y) * 111.195; };   // km
  const pausa = ms => new Promise(r => setTimeout(r, ms));
  async function um(base, path, b) {
    const ab = new AbortController(), t = setTimeout(() => ab.abort(), 25000);
    try { const r = await fetch(base + path, { method: 'POST', body: JSON.stringify(b), signal: ab.signal, referrerPolicy: 'no-referrer' }), j = await r.json().catch(() => null); if (!r.ok || !j) throw Object.assign(new Error('HTTP ' + r.status), { semEstrada: r.status === 400 }); return j; } finally { clearTimeout(t); }
  }
  /* servidor próprio primeiro, se houver; o público aceita 1 pedido por segundo de cada pessoa, por isso vão em fila */
  function post(path, b) {
    const f = async () => { if (CFG.rotas) try { return await um(CFG.rotas, path, b); } catch (e) { if (e.semEstrada) throw e; } const e = ult + 1050 - Date.now(); if (e > 0) await pausa(e); ult = Date.now(); return um(PUB, path, b); };
    const p = fila.then(f); fila = p.catch(() => { }); return p;
  }
  function abre6(s) { const o = []; let i = 0, a = 0, b = 0; while (i < s.length) for (let k = 0; k < 2; k++) { let v = 0, d = 0, c; do { c = s.charCodeAt(i++) - 63; v |= (c & 31) << d; d += 5; } while (c >= 32); v = v & 1 ? ~(v >> 1) : v >> 1; if (k) { b += v; o.push([b / 1e6, a / 1e6]); } else a += v; } return o; }
  const soma = l => { const c = [0]; for (let k = 1; k < l.length; k++) c.push(c[k - 1] + dist(l[k - 1], l[k])); return c; };
  /* lugar da linha mais perto de ll, a partir do pedaço de */
  function perto(l, ll, de = 0) {
    const cs = Math.cos(ll[1] * R); let d = 1e9, k = de, p = l[de]; for (let i = Math.max(1, de); i < l.length; i++) { const a = l[i - 1], b = l[i], dx = (b[0] - a[0]) * cs, dy = b[1] - a[1], ex = (ll[0] - a[0]) * cs, ey = ll[1] - a[1], t = Math.max(0, Math.min(1, (ex * dx + ey * dy) / (dx * dx + dy * dy || 1))), e = Math.hypot(ex - dx * t, ey - dy * t) * 111.195; if (e < d) { d = e; k = i; p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; } } return { d, k, ll: p };
  }
  async function apoio(a, b, f) {   // no meio da reta e, se cair no mar, cada vez mais para os lados
    const k = Math.cos((a[1] + b[1]) / 2 * R), dx = (b[0] - a[0]) * k, dy = b[1] - a[1], L = Math.hypot(dx, dy), c = [0, 1.5, -1.5, 3, -3, 4.5, -4.5].map(g => [a[0] + (b[0] - a[0]) * f - dy / L * g / k, a[1] + dy * f + dx / L * g]);
    const x = (await post('/locate', { locations: c.map(p => ({ lat: p[1], lon: p[0], search_filter: { min_road_class: 'primary' } })), costing: CFG.tipo, verbose: false })).find(y => y.edges && y.edges.length); if (!x) throw Object.assign(new Error('mar'), { semEstrada: true }); return { ll: [x.edges[0].correlated_lon, x.edges[0].correlated_lat] };
  }
  const pede = (t, filtro, ini, fim) => post('/route', { costing: CFG.tipo, units: 'kilometers', directions_type: 'maneuvers', locations: t.map((x, i) => {
    const L = { lat: +x.ll[1].toFixed(6), lon: +x.ll[0].toFixed(6), type: i && i < t.length - 1 ? 'through' : 'break', preferred_side: 'either' }, longe = x.z < 11;
    if (x.solto) { L.radius = longe ? 200 : 40; if (filtro && longe) L.search_filter = { min_road_class: ini + i > 0 && ini + i < fim ? 'primary' : 'secondary' }; } return L; }) });
  async function calcula(P) {
    const l = []; for (let i = 0; i < P.length; i++) { if (i) { const n = Math.ceil(dist(P[i - 1].ll, P[i].ll) / LIM); for (let k = 1; k < n; k++) l.push(await apoio(P[i - 1].ll, P[i].ll, k / n)); } l.push({ ll: P[i].ll, solto: P[i].solto, z: P[i].z, p: P[i] }); }
    const reta = (a, b) => { let s = 0; for (let i = a + 1; i <= b; i++) s += dist(l[i - 1].ll, l[i].ll); return s; }, U = l.length - 1; let L = [], h = 0; const corte = [];
    for (let a = 0; a < U;) {
      let b = a + 1; while (b < U && b - a < 9 && reta(a, b + 1) <= LIM) b++; const t = l.slice(a, b + 1); let j; try { j = await pede(t, true, a, U); } catch (e) { if (!e.semEstrada || !t.some(x => x.solto)) throw e; j = await pede(t, false, a, U); }
      const G = [].concat(...j.trip.legs.map((g, i) => abre6(g.shape).slice(i ? 1 : 0))), ini = L.length ? L.length - 1 : 0; L = L.concat(L.length ? G.slice(1) : G); j.trip.legs.forEach(g => g.maneuvers.forEach(m => { h += Math.max(m.time, CFG.tipo === 'truck' ? m.length / 90 * 3600 : 0) / 3600; }));   /* caminhão: até 90 km/h, como no app */ let de = 0;
      t.forEach((x, i) => { if (!i && a) return; const q = !i ? { k: 0, ll: G[0] } : i === t.length - 1 ? { k: G.length - 1, ll: G[G.length - 1] } : perto(G, x.ll, de); de = q.k; x.na = q.ll; if (x.p) corte.push(ini + q.k); }); a = b;
    }
    const cum = soma(L); return { l: L, h, cum, km: cum[cum.length - 1], corte, na: l.filter(x => x.p).map(x => x.na) };
  }
  /* sem resposta do servidor: linha direta entre os pontos, só para ver a ordem */
  const direta = P => { const l = P.map(p => p.ll), cum = soma(l); return { l, cum, km: cum[cum.length - 1], corte: l.map((_, i) => i), direta: true }; };
  const em = (r, s) => { let a = 0, b = r.cum.length - 1; s = Math.max(0, Math.min(r.km, s)); while (b - a > 1) { const m = (a + b) >> 1; r.cum[m] <= s ? a = m : b = m; } const k = (s - r.cum[a]) / (r.cum[b] - r.cum[a] || 1); return [r.l[a][0] + (r.l[b][0] - r.l[a][0]) * k, r.l[a][1] + (r.l[b][1] - r.l[a][1]) * k]; };
  return { cfg: c => { CFG = c; }, calcula, direta, dist, perto, soma, em };
})();
