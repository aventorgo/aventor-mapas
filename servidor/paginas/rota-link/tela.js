/* AVENTOR – página "Criar minha rota" (servidor v56, pedidorota.js): outra pessoa marca a rota e ela vai para o app do motorista. */
'use strict';
{
  const $ = i => document.getElementById(i), esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';'), CFG = JSON.parse($('cfg').textContent); Rota.cfg(CFG);
  const LOC = { br: 'pt-BR', pt: 'pt-PT', es: 'es-ES', fr: 'fr-FR', en: 'en-GB' }[CFG.g];
  const TX = {
    br: { ini: 'Toque no mapa onde a viagem começa', fim: 'Agora toque onde ela termina', passa: 'Toque ou puxe a linha para passar por outro lugar', um: 'Um dedo risca, dois dedos movem o mapa', mais: 'Pode continuar riscando', risca: 'Riscar com o dedo', de: 'De onde sai?', para: 'Para onde vai?', por: 'Por onde quer passar?', envia: 'Enviar rota', enviando: 'Enviando…', termina: 'Terminar', volta: 'Voltar', desfaz: 'Desfazer', calc: 'Procurando as estradas…', cerca: 'cerca de', sp: 'sem pausas', nao: 'Não achei estrada até esse ponto', vinte: 'Já são 20 passagens', rede: 'Sem internet. Tente de novo.', previa: 'O motorista vê a rota certinha no Aventor', okT: 'Rota enviada', okP: 'O motorista recebe no Aventor. Pode fechar esta página.', usT: 'Esta rota já foi enviada', usP: 'Para mandar outra, peça um link novo ao motorista.', veT: 'Este link não vale mais', veP: 'Peça um link novo ao motorista.', busca: 'Escreva a cidade, a rua ou as coordenadas.', nada: 'Não achei esse lugar.', tira: 'Tirar', co: 'Coordenadas', mapa: 'O mapa não abriu. Recarregue a página.', ponto: 'Ponto no mapa' },
    pt: { ini: 'Toque no mapa onde a viagem começa', fim: 'Agora toque onde ela termina', passa: 'Toque ou puxe a linha para passar por outro lugar', um: 'Um dedo risca, dois dedos movem o mapa', mais: 'Pode continuar a riscar', risca: 'Riscar com o dedo', de: 'De onde sai?', para: 'Para onde vai?', por: 'Por onde quer passar?', envia: 'Enviar rota', enviando: 'A enviar…', termina: 'Terminar', volta: 'Voltar', desfaz: 'Anular', calc: 'À procura das estradas…', cerca: 'cerca de', sp: 'sem pausas', nao: 'Não encontrei estrada até esse ponto', vinte: 'Já são 20 passagens', rede: 'Sem internet. Tente de novo.', previa: 'O motorista vê a rota certa no Aventor', okT: 'Rota enviada', okP: 'O motorista recebe-a no Aventor. Pode fechar esta página.', usT: 'Esta rota já foi enviada', usP: 'Para enviar outra, peça um link novo ao motorista.', veT: 'Este link já não é válido', veP: 'Peça um link novo ao motorista.', busca: 'Escreva a cidade, a rua ou as coordenadas.', nada: 'Não encontrei esse lugar.', tira: 'Tirar', co: 'Coordenadas', mapa: 'O mapa não abriu. Recarregue a página.', ponto: 'Ponto no mapa' },
    es: { ini: 'Toca en el mapa donde empieza el viaje', fim: 'Ahora toca donde termina', passa: 'Toca o arrastra la línea para pasar por otro lugar', um: 'Un dedo traza, dos dedos mueven el mapa', mais: 'Puedes seguir trazando', risca: 'Trazar con el dedo', de: '¿De dónde sale?', para: '¿A dónde va?', por: '¿Por dónde quieres pasar?', envia: 'Enviar ruta', enviando: 'Enviando…', termina: 'Terminar', volta: 'Volver', desfaz: 'Deshacer', calc: 'Buscando las carreteras…', cerca: 'unos', sp: 'sin pausas', nao: 'No encontré carretera hasta ese punto', vinte: 'Ya hay 20 pasos', rede: 'Sin internet. Inténtalo de nuevo.', previa: 'El conductor ve la ruta exacta en Aventor', okT: 'Ruta enviada', okP: 'El conductor la recibe en Aventor. Puedes cerrar esta página.', usT: 'Esta ruta ya se envió', usP: 'Para mandar otra, pide un enlace nuevo al conductor.', veT: 'Este enlace ya no es válido', veP: 'Pide un enlace nuevo al conductor.', busca: 'Escribe la ciudad, la calle o las coordenadas.', nada: 'No encontré ese lugar.', tira: 'Quitar', co: 'Coordenadas', mapa: 'El mapa no se abrió. Recarga la página.', ponto: 'Punto en el mapa' },
    fr: { ini: 'Touchez la carte là où le trajet commence', fim: 'Touchez maintenant l’arrivée', passa: 'Touchez ou tirez la ligne pour passer ailleurs', um: 'Un doigt trace, deux doigts déplacent la carte', mais: 'Vous pouvez continuer à tracer', risca: 'Tracer au doigt', de: 'D’où part-il ?', para: 'Où va-t-il ?', por: 'Par où passer ?', envia: 'Envoyer l’itinéraire', enviando: 'Envoi…', termina: 'Terminer', volta: 'Retour', desfaz: 'Annuler', calc: 'Recherche des routes…', cerca: 'environ', sp: 'sans pauses', nao: 'Aucune route trouvée jusqu’à ce point', vinte: 'Il y a déjà 20 étapes', rede: 'Pas d’internet. Réessayez.', previa: 'Le chauffeur voit l’itinéraire exact dans Aventor', okT: 'Itinéraire envoyé', okP: 'Le chauffeur le reçoit dans Aventor. Vous pouvez fermer cette page.', usT: 'Cet itinéraire a déjà été envoyé', usP: 'Pour en envoyer un autre, demandez un nouveau lien au chauffeur.', veT: 'Ce lien n’est plus valable', veP: 'Demandez un nouveau lien au chauffeur.', busca: 'Écrivez la ville, la rue ou les coordonnées.', nada: 'Lieu introuvable.', tira: 'Retirer', co: 'Coordonnées', mapa: 'La carte ne s’est pas ouverte. Rechargez la page.', ponto: 'Point sur la carte' },
    en: { ini: 'Tap the map where the trip starts', fim: 'Now tap where it ends', passa: 'Tap or pull the line to go another way', um: 'One finger draws, two fingers move the map', mais: 'You can keep drawing', risca: 'Draw with your finger', de: 'Where does it start?', para: 'Where does it end?', por: 'Which way?', envia: 'Send route', enviando: 'Sending…', termina: 'Done', volta: 'Back', desfaz: 'Undo', calc: 'Finding the roads…', cerca: 'about', sp: 'without breaks', nao: 'No road found to that point', vinte: 'That is already 20 stops', rede: 'No internet. Try again.', previa: 'The driver sees the exact route in Aventor', okT: 'Route sent', okP: 'The driver gets it in Aventor. You can close this page.', usT: 'This route was already sent', usP: 'To send another, ask the driver for a new link.', veT: 'This link is no longer valid', veP: 'Ask the driver for a new link.', busca: 'Type the city, street or coordinates.', nada: 'Place not found.', tira: 'Remove', co: 'Coordinates', mapa: 'The map did not open. Reload the page.', ponto: 'Point on the map' } }[CFG.g];
  const I = { volta: '<svg viewBox="0 0 24 24"><path d="M9 7L4 12l5 5M4 12h10a5 5 0 010 10h-2"/></svg>', manda: '<svg viewBox="0 0 24 24"><path d="M21 3L10 14M21 3l-7 18-4-7-7-4z"/></svg>', ok: '<svg viewBox="0 0 24 24"><path d="M5 13l5 5L20 7"/></svg>', x: '<svg viewBox="0 0 24 24"><path d="M7 7l10 10M17 7L7 17"/></svg>', rel: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/></svg>' };
  const calmo = matchMedia('(prefers-reduced-motion:reduce)').matches, MAX = 22, CH = 'rota-' + CFG.cod;
  let passo = CFG.e === 'livre' ? 'marca' : CFG.e, pts = [], antes = [], rota = null, marcas = [], map = null, qual = 0, tDica = 0, risca = false, chave = 0, calc = 0, riscos = [], fila = Promise.resolve();

  const letra = i => i === 0 ? 'A' : i === pts.length - 1 ? 'B' : i, classe = i => i === 0 ? ' ini' : i === pts.length - 1 ? ' fim' : '';
  const tempo = h => { const m = Math.round(h * 60 / 5) * 5; return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + String(m % 60).padStart(2, '0') : ''); };
  function dica(t, ms) { clearTimeout(tDica); $('dica').textContent = t || ''; $('dica').hidden = !t; if (t && ms) tDica = setTimeout(guia, ms); }
  function guia() { dica(passo !== 'marca' ? '' : risca ? (pts.length > 1 ? TX.mais : TX.um) : !pts.length ? TX.ini : pts.length < 2 ? TX.fim : pts.length < 3 ? TX.passa : ''); }
  /* nome da cidade mais perto, tirado do próprio mapa (não pergunta a ninguém) */
  function nomeDe(ll) {
    let b = 1e9, n = ''; const v = new Set(); for (const f of map.querySourceFeatures('mapa', { sourceLayer: 'place' })) { const c = { city: 14, town: 7, village: 2 }[f.properties.class], g = f.geometry; if (!c || g.type !== 'Point') continue; const nm = f.properties['name:latin'] || f.properties.name; if (!nm || v.has(nm + g.coordinates[0].toFixed(1))) continue; v.add(nm + g.coordinates[0].toFixed(1)); const d = Rota.dist(ll, g.coordinates) - c; if (d < b) { b = d; n = nm; } }
    return b < 45 ? n.slice(0, 60) : '';
  }
  const mostraNome = p => p.nome || p.ll[1].toFixed(3) + ', ' + p.ll[0].toFixed(3);
  const kmPx = () => 78.27 * Math.cos(map.getCenter().lat * Math.PI / 180) / 2 ** map.getZoom();
  const novo = (ll, nome, z) => { const x = ((ll[0] + 540) % 360 + 360) % 360 - 180; return { ll: [x, ll[1]], nome: nome || nomeDe([x, ll[1]]), dado: !!nome, solto: !nome, z: z ?? (nome ? 14 : map.getZoom()) }; };
  const copia = () => pts.map(p => Object.assign({}, p)), guarda = () => { antes.push(copia()); if (antes.length > 40) antes.shift(); };
  function onde(ll) { if (pts.length < 2) return pts.length; if (!rota) { let b = 1e9, i = 1; for (let n = 1; n < pts.length; n++) { const d = Rota.dist(pts[n - 1].ll, ll) + Rota.dist(ll, pts[n].ll) - Rota.dist(pts[n - 1].ll, pts[n].ll); if (d < b) { b = d; i = n; } } return i; } const k = Rota.perto(rota.l, ll).k; let i = 1; while (i < pts.length - 1 && rota.corte[i] < k) i++; return i; }
  function assenta(P, r) { P.forEach((p, i) => { if (!p.solto || !r.na) return; p.ll = r.na[i]; p.solto = false; if (!p.dado) p.nome = nomeDe(p.ll) || p.nome; }); }
  /* conta a rota dos pontos de agora; ponto que não tem estrada volta atrás; sem resposta do servidor fica a linha direta e dá para enviar */
  async function muda(enq) {
    const c = ++chave; if (pts.length < 2) { rota = null; calc = 0; desenha(); guia(); return true; }
    calc = 1; desenha(); const P = pts; let r = null, ruim = false;
    try { r = await Rota.calcula(P); if (c !== chave) return false; await endireita(P, r, x => c === chave && (r = x)); } catch (e) { if (c !== chave) return false; if (e.semEstrada && !r) ruim = true; else if (!r) r = Rota.direta(P); }
    if (c !== chave) return false; calc = 0;
    if (ruim) { pts = antes.pop() || []; if (pts.length > 1) await muda(); else { rota = null; desenha(); } dica(TX.nao, 3500); return false; }
    assenta(P, r); rota = r; desenha(); guia(); if (enq) enquadra(); return true;
  }
  /* "mais ou menos onde quer passar": se o caminho direto passa ali ao lado do dedo, vale ele, e não um desvio até a estrada vizinha */
  async function endireita(P, r, troca) {
    let mexeu = false; for (let i = 1; i < P.length - 1; i++) { const p = P[i]; if (!p.solto || p.z >= 11) continue; const px = 78.27 * Math.cos(p.ll[1] * Math.PI / 180) / 2 ** p.z, s = r.cum[r.corte[i]], g = Math.min(30 * px, 200), a = Math.max(r.cum[r.corte[i - 1]], s - g), b = Math.min(r.cum[r.corte[i + 1]], s + g); if (b - a < Rota.dist(Rota.em(r, a), Rota.em(r, b)) * 1.12) continue;   // já vai quase reto: não há desvio
      const d = await Rota.calcula([{ ll: Rota.em(r, a) }, { ll: Rota.em(r, b) }]), q = Rota.perto(d.l, p.ll); if (q.d < 14 * px) { p.ll = q.ll; p.solto = false; if (!p.dado) p.nome = nomeDe(p.ll) || p.nome; mexeu = true; } }
    if (mexeu) troca(await Rota.calcula(P));
  }
  const poe = (id, c) => map.getSource(id).setData({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: c.length > 1 ? c : [] } });
  const tracos = extra => map.getSource('traco').setData({ type: 'Feature', properties: {}, geometry: { type: 'MultiLineString', coordinates: riscos.concat(extra && extra.length > 1 ? [extra] : []).filter(l => l.length > 1) } });
  function desenha() { if (!map) { painel(); return; } const d = rota && rota.direta; poe('rota', rota && !d ? rota.l : []); poe('reta', d || (!rota && pts.length > 1 && !riscos.length) ? pts.map(p => p.ll) : []); bolas(); painel(); salva(); }
  function enquadra(ms = 600) { if (!rota) return; map.resize(); const b = new maplibregl.LngLatBounds(); rota.l.forEach(p => b.extend(p)); map.fitBounds(b, { padding: { top: 124, bottom: 90, left: 44, right: 44 }, maxZoom: 13, duration: calmo ? 0 : ms }); }

  function bolas() {
    marcas.forEach(m => m.remove()); marcas = []; const livre = passo === 'marca' && !risca;
    pts.forEach((p, i) => {
      const e = document.createElement('div'); e.className = 'mk'; e.innerHTML = '<i class="bola' + classe(i) + '" style="font-style:normal">' + letra(i) + '</i>';
      const m = new maplibregl.Marker({ element: e, draggable: livre }).setLngLat(p.ll).addTo(map); marcas.push(m); let mexeu = false;
      m.on('dragstart', () => { mexeu = true; }); m.on('drag', () => { const q = pts.map(x => x.ll); q[i] = m.getLngLat().toArray(); poe('reta', q.slice(Math.max(0, i - 1), i + 2)); });
      m.on('dragend', () => { guarda(); pts = pts.slice(); pts[i] = novo(m.getLngLat().toArray()); muda(); });
      e.addEventListener('click', x => { x.stopPropagation(); if (!mexeu && livre && i && i < pts.length - 1) tira(i); });
    });
  }
  const tira = i => { guarda(); pts = pts.filter((_, k) => k !== i); muda(); };
  function insere(i, ll) { if (pts.length >= MAX) { dica(TX.vinte, 3000); desenha(); return; } guarda(); const n = novo(ll); pts = [...pts.slice(0, i), n, ...pts.slice(i)]; muda(pts.length === 2); }
  const toca = ll => { if (passo === 'marca') insere(onde(ll), ll); };

  function painel() {
    const P = $('painel'), A = $('aviso'); let h = '', a = '';
    if (passo === 'marca' && risca) h = (pts.length > 1 ? '<p class="nome">' + esc(mostraNome(pts[0])) + ' → ' + esc(mostraNome(pts[pts.length - 1])) + '</p>' + km() : '') + '<div class="lin">' + desf() + '<button class="btn" data-b="risca">' + (pts.length > 1 ? TX.termina : TX.volta) + '</button></div>';
    else if (passo === 'marca' || passo === 'envio') { const l = pts.length > 1 ? pts : [pts[0], null], u = l.length - 1;
      h = '<div class="pt">' + l.map((p, i) => '<div><button class="ir" data-e="' + i + '"><i class="bola' + (i ? i === u ? ' fim' : '' : ' ini') + '" style="font-style:normal">' + (i ? i === u ? 'B' : i : 'A') + '</i>' + (p ? '<b>' + esc(mostraNome(p)) + '</b>' : '<span>' + (i ? TX.para : TX.de) + '</span>') + '</button>' + (i && i < u ? '<button class="x" data-t="' + i + '" aria-label="' + esc(TX.tira + ' ' + mostraNome(p)) + '">' + I.x + '</button>' : '') + '</div>').join('') + '</div>' + km() + '<div class="lin">' + desf() + '<button class="btn" data-b="envia"' + (pts.length > 1 && !calc && passo === 'marca' ? '' : ' disabled') + '>' + I.manda + (passo === 'envio' ? TX.enviando : TX.envia) + '</button></div>'; }
    else { const k = { enviada: ['', I.ok, TX.okT, TX.okP], usado: ['', I.ok, TX.usT, TX.usP], vencido: [' no', I.rel, TX.veT, TX.veP] }[passo]; a = '<div class="cart"><div class="sel' + k[0] + '">' + k[1] + '</div><h2>' + k[2] + '</h2><p style="margin:0">' + k[3] + '</p></div>'; }
    P.innerHTML = h; A.innerHTML = a; A.hidden = !a; $('riscar').hidden = passo !== 'marca' || !map; $('riscar').classList.toggle('on', risca); $('riscar').setAttribute('aria-pressed', risca); $('lousa').hidden = !risca || passo !== 'marca';
  }
  const km = () => pts.length < 2 ? '' : calc ? '<p class="km calc">' + TX.calc + '</p>' : rota && !rota.direta ? '<p class="km">' + TX.cerca + ' ' + Math.round(rota.km).toLocaleString(LOC) + ' km · ' + tempo(rota.h) + ' ' + TX.sp + '</p>' : '<p class="km calc">' + TX.previa + '</p>';
  const desf = () => '<button class="red" data-b="desfaz" aria-label="' + TX.desfaz + '"' + (antes.length ? '' : ' disabled') + '>' + I.volta + '</button>';
  async function envia() {
    if (pts.length < 2 || calc) return; passo = 'envio'; bolas(); painel(); let s = 0; try { const r = await fetch('/v1/rota/envia', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cod: CFG.cod, pts: pts.map(p => [+p.ll[0].toFixed(5), +p.ll[1].toFixed(5), p.nome || '']) }) }); s = r.status; } catch (e) { }
    passo = s === 200 ? 'enviada' : s === 409 ? 'usado' : s === 410 ? 'vencido' : 'marca'; if (passo !== 'marca') { try { sessionStorage.removeItem(CH); } catch (e) { } } desenha(); passo === 'marca' ? dica(TX.rede, 4000) : guia();
  }
  const ACAO = { envia, risca: () => { risca = !risca; if (map) map.stop(); desenha(); guia(); if (!risca) enquadra(); }, desfaz: () => { if (!antes.length) return; riscos = []; tracos(); fila = Promise.resolve(); pts = antes.pop(); muda(); } };
  $('tela').addEventListener('click', e => { const b = e.target.closest('[data-b],[data-e],[data-t]'); if (!b || b.disabled || passo !== 'marca') return; if (b.dataset.t) tira(+b.dataset.t); else if (b.dataset.e) escreve(+b.dataset.e); else ACAO[b.dataset.b](); });

  /* riscar com o dedo: um dedo risca (perto da borda o mapa anda), dois dedos movem e dão zoom, um toque marca. Cada risco continua do fim da rota. */
  {
    const el = $('lousa'), D = new Map(), B = 48; let l = null, dedo = null, p0 = null, t0 = 0, d0 = 0, z0 = 0, preso = null, dois = false, raf = 0;
    const xy = e => { const r = el.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }, dd = () => { const [a, b] = [...D.values()]; return { d: Math.max(20, Math.hypot(a[0] - b[0], a[1] - b[1])), m: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] }; };
    const larga = () => { cancelAnimationFrame(raf); l = dedo = null; tracos(); };
    const soma = () => { const ll = map.unproject(dedo).toArray(), u = map.project(l[l.length - 1]); if (Math.hypot(u.x - dedo[0], u.y - dedo[1]) > 4) { l.push(ll); tracos(l); } };
    const solta = () => { const t = l, d = dedo, toque = Date.now() - t0 < 350 && Math.hypot(d[0] - p0[0], d[1] - p0[1]) < 12; larga(); if (toque) entra([map.unproject(d).toArray()]); else if (t.length > 2) entra(t); };
    const beira = () => { if (!l) return; const W = el.clientWidth, H = el.clientHeight - 20, f = (v, m) => v < B ? -(B - v) / B : v > m - B ? (v - m + B) / B : 0, lim = v => Math.max(-1, Math.min(1, v)), x = lim(f(dedo[0], W)), y = lim(f(dedo[1], H)); if ((x || y) && Date.now() - t0 > 350) { map.panBy([x * 5, y * 5], { duration: 0 }); soma(); } raf = requestAnimationFrame(beira); };
    el.onpointerdown = e => { if (!map) return; try { el.setPointerCapture(e.pointerId); } catch (x) { } D.set(e.pointerId, xy(e));
      if (D.size === 2) { dois = true; if (l) { if (Date.now() - t0 > 450) solta(); else larga(); } map.stop(); const q = dd(); d0 = q.d; z0 = map.getZoom(); preso = map.unproject(q.m); return; } if (D.size > 2) return;
      dois = false; map.stop(); dedo = p0 = xy(e); t0 = Date.now(); l = [map.unproject(dedo).toArray()]; raf = requestAnimationFrame(beira); };
    el.onpointermove = e => { if (!D.has(e.pointerId)) return; D.set(e.pointerId, xy(e)); if (D.size === 2 && dois) { const q = dd(); map.jumpTo({ zoom: Math.max(2.5, Math.min(17, z0 + Math.log2(q.d / d0))) }); const n = map.project(preso); map.panBy([n.x - q.m[0], n.y - q.m[1]], { duration: 0 }); } else if (l) { dedo = xy(e); soma(); } };
    el.onpointerup = e => { D.delete(e.pointerId); if (!dois && l) solta(); }; el.onpointercancel = e => { D.delete(e.pointerId); larga(); };
    el.onwheel = e => { e.preventDefault(); if (!l) map.jumpTo({ zoom: map.getZoom() - e.deltaY / 300, around: map.unproject(xy(e)) }); };
  }
  function entra(l) { const px = kmPx(), z = map.getZoom(); riscos.push(l); tracos(); const f = fila = fila.then(() => riscos.includes(l) ? encaixa(l, px, z) : 0).catch(e => console.warn(e)).then(() => { riscos = riscos.filter(x => x !== l); if (f === fila || !riscos.length) tracos(); }); }
  /* o risco vira rota com o mínimo de passagens: só entra ponto onde a rota normal foge do risco */
  async function encaixa(l, px, z) {
    const tol = 16 * px, vivo = () => riscos.includes(l), um = ll => novo(ll, '', z); if (pts.length >= MAX) { dica(TX.vinte, 3000); return; }
    if (!pts.length && l.length < 2) { guarda(); pts = [um(l[0])]; await muda(); return; }
    const base = pts.length ? copia() : [um(l[0])], fim = um(l[l.length - 1]), c = Rota.soma(l), U = c[c.length - 1]; let S = []; if (l.length > 1) for (let i = 0; i < 40; i++) S.push(l[c.findIndex(x => x >= U * i / 40)]);
    const velho = base[base.length - 1]; if (velho.S && base.length > 1) { base.pop(); S = velho.S.concat([velho.ll], S); }   // só tirou o dedo ali: não é passagem, a menos que a rota fuja dali
    const de = base[base.length - 1], ac = []; S.forEach((p, i) => ac.push((i ? ac[i - 1] : 0) + Rota.dist(i ? S[i - 1] : de.ll, p))); const T = ac.length ? ac[ac.length - 1] + Rota.dist(S[S.length - 1], fim.ll) : 0;
    const usados = [0, T]; let meio = [], r = null; calc = 1; const kc = ++chave; painel();
    for (let volta = 0; ; volta++) {
      const q = [...base, ...meio.map(m => m.p), fim].map(p => Object.assign({}, p)); let n; try { n = await Rota.calcula(q); } catch (e) { if (!vivo() || kc !== chave) return; if (!r) { calc = 0; if (e.semEstrada) { desenha(); dica(TX.nao, 3500); return; } r = Rota.direta(q); break; } break; }
      if (!vivo() || kc !== chave) return; r = n; const g = 24 * px, fora = meio.filter((m, i) => { if (!m.nova) return false; m.nova = false; const s = r.cum[r.corte[base.length + i]]; return s > g && s < r.km - g && Rota.dist(Rota.em(r, s - g), Rota.em(r, s + g)) < g * .7; });   // só entraria e voltaria pela mesma estrada
      if (fora.length) { meio = meio.filter(m => !fora.includes(m)); if (volta < 7) continue; }
      if (volta > 4 || q.length >= MAX - 1) break;
      /* o lugar onde a rota mais foge e, no mesmo pedido, outro bem longe dele: menos espera */
      const L = r.l.slice(r.corte[base.length - 1]), D = S.map((p, i) => usados.some(u => Math.abs(u - ac[i]) < 45 * px) ? 0 : Rota.perto(L, p).d), pos = []; for (let k = 0; k < 2; k++) { let x = -1, pior = tol; D.forEach((d, i) => { if (d > pior && pos.every(j => Math.abs(ac[i] - ac[j]) > T / 3)) { pior = d; x = i; } }); if (x >= 0) pos.push(x); }
      if (!pos.length) break; pos.forEach(x => { usados.push(ac[x]); meio.push({ s: ac[x], p: um(S[x]), nova: true }); }); meio.sort((a, b) => a.s - b.s);
    }
    const P = [...base, ...meio.map(m => m.p), fim]; if (r.corte.length !== P.length) r = await Rota.calcula(P).catch(() => Rota.direta(P)); if (!vivo() || kc !== chave) return;
    const u = meio.length ? meio[meio.length - 1].s : -1; fim.S = l.length > 1 || velho.S ? S.filter((_, i) => ac[i] > u) : undefined; guarda(); assenta(P, r); pts = P; rota = r; calc = 0; riscos = riscos.filter(x => x !== l); desenha(); guia();
  }

  /* escrever o lugar: cidade, rua ou coordenadas (Photon, dados do OpenStreetMap) */
  let achados = [], guardado = null, tB = 0, nB = 0;
  function escreve(i) { qual = i; $('busca').hidden = false; $('q').value = ''; const t = i ? i < pts.length - 1 ? TX.por : TX.para : TX.de; $('q').placeholder = t; $('q').setAttribute('aria-label', t); lista([]); $('q').focus(); }
  const lista = (l, t) => { achados = l; $('res').innerHTML = l.map((x, i) => '<button data-i="' + i + '"><b>' + esc(x.n) + '</b><small>' + esc(x.s) + '</small></button>').join('') || '<p>' + (t || TX.busca) + '</p>'; };
  async function acha() {
    const t = $('q').value.trim(), n = ++nB, c = /^(-?\d{1,2}[.,]\d+)[ ,;]+(-?\d{1,3}[.,]\d+)$/.exec(t); if (c) { const la = +c[1].replace(',', '.'), lo = +c[2].replace(',', '.'); return lista(Math.abs(la) <= 90 && Math.abs(lo) <= 180 ? [{ n: TX.co, s: la + ', ' + lo, ll: [lo, la], co: true }] : []); } if (t.length < 3) return lista([]);
    try { const m = map.getCenter(), r = await fetch('https://photon.komoot.io/api/?limit=8&q=' + encodeURIComponent(t) + '&lat=' + m.lat.toFixed(2) + '&lon=' + m.lng.toFixed(2) + '&zoom=5' + (/fr|en/.test(CFG.g) ? '&lang=' + CFG.g : ''), { referrerPolicy: 'no-referrer' }), j = await r.json(); if (n !== nB) return;
      lista((j.features || []).map(f => { const p = f.properties, rua = [p.street, p.housenumber].filter(Boolean).join(' '), nm = p.name || rua || p.city || ''; return { n: nm, s: [p.name && rua, p.postcode, p.city !== nm && p.city, p.state, p.country].filter(Boolean).join(', '), ll: f.geometry.coordinates }; }).filter(x => x.n), TX.nada); } catch (e) { if (n === nB) lista([], TX.rede); }
  }
  $('q').oninput = () => { clearTimeout(tB); nB++; tB = setTimeout(acha, 350); }; $('q').onkeydown = e => { if (e.key === 'Enter' && achados[0]) pega(0); if (e.key === 'Escape') $('busca').hidden = true; }; $('bv').onclick = () => { $('busca').hidden = true; guardado = null; }; $('bv').setAttribute('aria-label', TX.volta);
  $('res').onclick = e => { const b = e.target.closest('[data-i]'); if (b) pega(+b.dataset.i); };
  function pega(k) {
    const x = achados[k], n = { ll: x.ll, nome: x.co ? '' : x.n.slice(0, 60), dado: !x.co, solto: false, z: 14 }; $('busca').hidden = true; $('q').blur(); if (!pts.length && qual) { guardado = n; escreve(0); return; }   // chegada escrita antes do início
    guarda(); pts = pts.slice(); pts[Math.min(qual, pts.length)] = n; if (guardado && pts.length === 1) pts.push(guardado); guardado = null; muda(true); if (pts.length === 1) map.easeTo({ center: n.ll, zoom: 8 });
  }

  /* guarda o que foi marcado quando a página recarrega */
  let pronto = false; function salva() { if (pronto && passo === 'marca') try { sessionStorage.setItem(CH, JSON.stringify(pts.map(p => [p.ll, p.nome, p.dado]))); } catch (e) { } }
  function volta() { try { const s = JSON.parse(sessionStorage.getItem(CH)); if (Array.isArray(s)) pts = s.map(([ll, nome, dado]) => ({ ll, nome, dado, solto: false, z: 14 })); } catch (e) { } }

  const larg = (a, b, c, d) => ['interpolate', ['exponential', 1.4], ['zoom'], 4, a, 8, b, 12, c, 17, d], rl = () => ({ type: 'geojson', data: { type: 'FeatureCollection', features: [] } }), redondo = { 'line-join': 'round', 'line-cap': 'round' };
  /* nome e número de estrada desenhados como imagem: o mapa não busca letras em outro site */
  function letreiro(id) {
    const [t, g, ...r] = id.split('|'), n = r.join('|').slice(0, 60), c = document.createElement('canvas'), x = c.getContext('2d'), v = t === 'v', s = v ? 26 : [22, 25, 30][g], f = (v || g === '2' ? 800 : 700) + ' ' + s + 'px Inter,system-ui,sans-serif'; x.font = f; c.width = Math.ceil(x.measureText(n).width) + (v ? 22 : 12); c.height = v ? 38 : s + 14; x.font = f; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round';
    if (v) { x.fillStyle = '#fff'; x.beginPath(); x.roundRect(1, 1, c.width - 2, 36, 7); x.fill(); x.lineWidth = 2; x.strokeStyle = '#0b1420'; x.stroke(); x.fillStyle = '#0b1420'; x.fillText(n, c.width / 2, 20); }
    else { x.lineWidth = 6; x.strokeStyle = '#04101d'; x.strokeText(n, c.width / 2, c.height / 2); x.fillStyle = ['#b9cbd9', '#d5e4ee', '#fff'][g]; x.fillText(n, c.width / 2, c.height / 2); }
    if (!map.hasImage(id)) map.addImage(id, x.getImageData(0, 0, c.width, c.height), { pixelRatio: 2 });
  }
  /* começa perto de quem abriu, só pelo fuso horário do aparelho (não pede a localização) */
  function vista() { let z = ''; try { z = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) { } return /^America\/(Sao_Paulo|Bahia|Fortaleza|Recife|Belem|Manaus|Cuiaba|Campo_Grande|Maceio|Araguaina|Porto_Velho|Rio_Branco|Boa_Vista)/.test(z) ? { center: [-48.5, -17], zoom: 3.6 } : /^America\/(Argentina|Buenos|Santiago|Montevideo|Asuncion|La_Paz|Lima|Bogota|Caracas|Guayaquil)/.test(z) ? { center: [-63, -22], zoom: 3 } : /^America\//.test(z) ? { center: [-96, 39], zoom: 3.2 } : /^Europe\/(Lisbon|Madrid)/.test(z) ? { center: [-3.6, 41.2], zoom: 4.9 } : { center: [2.8, 46.2], zoom: 4.1 }; }
  async function carrega() {
    await Promise.all([document.fonts.load('800 20px Inter'), document.fonts.load('700 20px Inter')]).catch(() => { });
    const V = (id, f, cor, w, mz, extra) => ({ id, type: 'line', source: 'mapa', 'source-layer': 'transportation', minzoom: mz, filter: ['in', ['get', 'class'], ['literal', f]], layout: redondo, paint: { 'line-color': cor, 'line-width': w, ...extra } }), fila2 = (id, cor, w, o = 1) => ({ id, type: 'line', source: id.split('-')[0], layout: redondo, paint: { 'line-color': cor, 'line-width': w, 'line-opacity': o } });
    const nome = ['coalesce', ['get', 'name:latin'], ['get', 'name'], ''], cl = ['get', 'class'];
    map = new maplibregl.Map({ container: 'mapa', ...vista(), minZoom: 2.5, maxZoom: 17, attributionControl: false, dragRotate: false, pitchWithRotate: false, touchPitch: false, renderWorldCopies: false, clickTolerance: 8, fadeDuration: 150,
      style: { version: 8, sources: { mapa: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' }, rota: rl(), reta: rl(), traco: rl() },
        layers: [{ id: 'terra', type: 'background', paint: { 'background-color': '#030b16' } }, { id: 'cidade', type: 'fill', source: 'mapa', 'source-layer': 'landuse', filter: ['in', cl, ['literal', ['residential', 'industrial', 'commercial']]], paint: { 'fill-color': '#0a1a2a' } },
          { id: 'mar', type: 'fill', source: 'mapa', 'source-layer': 'water', paint: { 'fill-color': '#04203a' } }, { id: 'front', type: 'line', source: 'mapa', 'source-layer': 'boundary', filter: ['all', ['==', ['get', 'admin_level'], 2], ['!=', ['get', 'maritime'], 1]], paint: { 'line-color': '#4a728f', 'line-width': 1.1, 'line-dasharray': [4, 3] } },
          V('v4', ['minor', 'service', 'track'], '#16384f', larg(0, 0, .6, 9), 12.5), V('v3', ['tertiary'], '#0d4660', larg(0, .3, 1.4, 11), 9), V('v2', ['secondary'], '#0f5d80', larg(0, .8, 2, 13), 8), V('v1', ['primary', 'trunk'], '#0f86ad', larg(.5, 1.5, 3.200, 15), 5), V('v0', ['motorway'], '#1fbfe0', larg(.8, 2, 4, 17), 4),
          fila2('rota-b', '#fff', 9), fila2('rota-c', '#1583e0', 6), { id: 'reta', type: 'line', source: 'reta', paint: { 'line-color': '#7fd4ff', 'line-width': 4, 'line-dasharray': [2, 1.6] } }, fila2('traco', '#ffb02e', 6, .85), { id: 'rp', type: 'line', source: 'rota', paint: { 'line-color': '#000', 'line-opacity': .01, 'line-width': 34 } },
          { id: 'rua', type: 'symbol', source: 'mapa', 'source-layer': 'transportation_name', minzoom: 14, filter: ['all', ['has', 'name'], ['in', cl, ['literal', ['primary', 'secondary', 'tertiary', 'minor']]]], layout: { 'symbol-placement': 'line', 'symbol-spacing': 300, 'icon-image': ['concat', 'c|0|', nome], 'icon-size': .85, 'icon-rotation-alignment': 'map', 'icon-keep-upright': true, 'icon-padding': 6 } },
          { id: 'pl', type: 'symbol', source: 'mapa', 'source-layer': 'transportation_name', minzoom: 6, filter: ['all', ['has', 'ref'], ['in', cl, ['literal', ['motorway', 'trunk', 'primary']]], ['<=', ['length', ['get', 'ref']], 12]], layout: { 'symbol-placement': 'line', 'symbol-spacing': 320, 'icon-image': ['concat', 'v|0|', ['get', 'ref']], 'icon-rotation-alignment': 'viewport', 'icon-padding': 14 } },
          { id: 'cid', type: 'symbol', source: 'mapa', 'source-layer': 'place', filter: ['step', ['zoom'], ['all', ['==', cl, 'city'], ['<=', ['coalesce', ['get', 'rank'], 99], 6]], 4.7, ['==', cl, 'city'], 7, ['in', cl, ['literal', ['city', 'town']]], 10, ['in', cl, ['literal', ['city', 'town', 'village']]], 13, ['in', cl, ['literal', ['city', 'town', 'village', 'suburb', 'hamlet']]]], layout: { 'icon-image': ['concat', 'c|', ['match', cl, 'city', '2', 'town', '1', '0'], '|', nome], 'symbol-sort-key': ['coalesce', ['get', 'rank'], 99], 'icon-padding': 5 } }] } });
    map.touchZoomRotate.disableRotation(); map.on('styleimagemissing', e => letreiro(e.id)); window.mapa = map;
    await new Promise((ok, no) => { const t = setTimeout(() => no(new Error('demora')), 30000); map.once('load', () => { clearTimeout(t); ok(); }); }); map.on('click', e => { if (!puxou) toca(e.lngLat.toArray()); puxou = false; });
    /* puxar a linha cria uma passagem naquele pedaço */
    let puxou = false; const pega = e => {
      if (passo !== 'marca' || !rota || calc || (e.originalEvent.touches && e.originalEvent.touches.length > 1) || e.originalEvent.target.closest('.mk')) return; e.preventDefault(); const i = onde(e.lngLat.toArray()), p0 = e.point, toque = e.type === 'touchstart'; let on = false, ll = null; puxou = false;
      const mv = x => { if (!on && Math.hypot(x.point.x - p0.x, x.point.y - p0.y) < 9) return; on = true; ll = x.lngLat.toArray(); poe('reta', [pts[i - 1].ll, ll, pts[i].ll]); };
      const fim = () => { map.off(toque ? 'touchmove' : 'mousemove', mv); map.off(toque ? 'touchend' : 'mouseup', fim); if (toque) map.off('touchcancel', fim); if (!on) return; puxou = !toque; insere(i, ll); };
      map.on(toque ? 'touchmove' : 'mousemove', mv); map.on(toque ? 'touchend' : 'mouseup', fim); if (toque) map.on('touchcancel', fim); };
    map.on('mousedown', 'rp', pega); map.on('touchstart', 'rp', pega); map.on('mousedown', () => { puxou = false; });
    volta(); pronto = true; $('carga').hidden = true; await muda(true);
  }
  $('riscar').querySelector('span').textContent = TX.risca; painel(); if (passo === 'marca') carrega().catch(e => { console.error(e); map = null; painel(); $('carga').hidden = false; $('carga').innerHTML = '<span>' + TX.mapa + '</span>'; }); else $('carga').hidden = true;
  window.rotaLink = { get risca() { return risca; }, get pts() { return pts; }, get rota() { return rota; }, get passo() { return passo; }, get calc() { return calc; }, get livre() { return !riscos.length && !calc; } };   // só testes
}
