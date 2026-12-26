/* AVENTOR – página de um ponto partilhado (v45, 26/12/2026). GET /p/<lat>,<lng>?n=<nome>
   Quem recebe o link abre o lugar no AVENTOR (aventor-ponto://p/…) ou no mapa que já usa. Tudo vem no próprio endereço: não grava nada,
   não usa a base de dados e não diz quem partilhou. O nome é texto de fora: entra sempre escapado e sem aspeto de link. */
const T = {
  br: { l: 'pt-BR', p: 'Ponto no mapa', a: 'Abrir no AVENTOR', o: 'Abrir em outro mapa', c: 'Copiar coordenadas', k: 'Copiado', x: 'Link incompleto', y: 'Peça o link de novo a quem enviou.' },
  pt: { l: 'pt-PT', p: 'Ponto no mapa', a: 'Abrir no AVENTOR', o: 'Abrir noutro mapa', c: 'Copiar coordenadas', k: 'Copiado', x: 'Link incompleto', y: 'Peça o link de novo a quem o enviou.' },
  es: { l: 'es', p: 'Punto en el mapa', a: 'Abrir en AVENTOR', o: 'Abrir en otro mapa', c: 'Copiar coordenadas', k: 'Copiado', x: 'Enlace incompleto', y: 'Pide el enlace de nuevo a quien te lo envió.' },
  fr: { l: 'fr', p: 'Point sur la carte', a: 'Ouvrir dans AVENTOR', o: 'Ouvrir dans une autre carte', c: 'Copier les coordonnées', k: 'Copié', x: 'Lien incomplet', y: 'Redemandez le lien à la personne qui l’a envoyé.' },
  en: { l: 'en', p: 'Point on the map', a: 'Open in AVENTOR', o: 'Open in another map', c: 'Copy coordinates', k: 'Copied', x: 'Incomplete link', y: 'Ask the sender for the link again.' } };
const IMG = 'https://raw.githubusercontent.com/aventorgo/aventor-mapas/main/servidor/imagens/';
const lingua = req => { const a = (req.headers.get('Accept-Language') || 'pt-BR').toLowerCase(); return /^pt-pt/.test(a) ? 'pt' : /^pt/.test(a) ? 'br' : T[a.slice(0, 2)] ? a.slice(0, 2) : 'en'; };
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/* nome: 80 caracteres, sem controlos nem texto invertido, e sem endereços (a página não serve para levar gente a outro site) */
const nome = n => { const t = String(n || '').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80).trim(); return /https?:|www\.|:\/\//i.test(t) ? '' : t; };
export function paginaPonto(url, req) {
  const t = T[lingua(req)], m = /^\/p\/(-?\d{1,2}(?:\.\d{1,8})?),(-?\d{1,3}(?:\.\d{1,8})?)\/?$/.exec(url.pathname.replace(/%2C/i, ',')), la = m ? +m[1] : NaN, lo = m ? +m[2] : NaN, ok = Math.abs(la) <= 90 && Math.abs(lo) <= 180;
  const c = ok ? la.toFixed(5) + ',' + lo.toFixed(5) : '', n = nome(url.searchParams.get('n')), tit = ok ? n || t.p : t.x, q = encodeURIComponent(n || t.p);
  const corpo = ok ? `<div class="pin"><svg viewBox="0 0 40 52" width="62" height="80" aria-hidden="true"><path d="M20 50S4 31 4 19a16 16 0 0 1 32 0c0 12-16 31-16 31z" fill="#e5322d" stroke="#fff" stroke-width="2.5"/><circle cx="20" cy="19" r="6.5" fill="#fff"/></svg></div>
<h1>${esc(tit)}</h1><p class="co">${c.replace(',', ', ')}</p>
<a class="b" href="aventor-ponto://p/${c}${n ? '?n=' + encodeURIComponent(n).replace(/[!'()*]/g, x => '%' + x.charCodeAt(0).toString(16).toUpperCase()) : ''}">${t.a}</a>
<p class="o">${t.o}</p><div class="g"><a href="https://www.google.com/maps/search/?api=1&amp;query=${c.replace(',', '%2C')}">Google Maps</a><a href="https://waze.com/ul?ll=${c.replace(',', '%2C')}&amp;navigate=yes">Waze</a><a class="ap" href="https://maps.apple.com/?ll=${c}&amp;q=${esc(q)}">Apple Maps</a></div>
<button id="c" data-c="${c.replace(',', ', ')}" data-k="${t.k}">${t.c}</button>` : `<h1>${t.x}</h1><p class="co">${t.y}</p>`;
  const html = `<!doctype html><html lang="${t.l}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><meta name="referrer" content="no-referrer"><meta name="theme-color" content="#060b1c">
<title>${esc(tit)} · AVENTOR</title><meta property="og:site_name" content="AVENTOR"><meta property="og:title" content="📍 ${esc(tit)}"><meta property="og:description" content="${ok ? c.replace(',', ', ') : 'AVENTOR'}"><meta property="og:type" content="website"><meta property="og:image" content="${IMG}logo.png"><meta name="twitter:card" content="summary">
<style>*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;background:radial-gradient(120% 70% at 50% 0,#1b2f6b 0,#0a1230 45%,#060b1c 100%);color:#eef4ff;font:17px/1.4 system-ui,-apple-system,Roboto,sans-serif}main{width:100%;max-width:430px;padding:28px 22px 36px;text-align:center}.lg{width:190px;height:auto}.pin{margin:26px 0 8px}h1{margin:0;font-size:29px;line-height:1.15;text-wrap:balance;overflow-wrap:anywhere}.co{margin:8px 0 24px;color:#a9bee0}.b{display:block;padding:18px;border-radius:16px;background:#1ea7ff;color:#04111f;font-size:19px;font-weight:700;text-decoration:none}.o{margin:24px 0 10px;color:#a9bee0;font-size:15px}.g{display:flex;gap:10px}.g a,button{flex:1;display:block;padding:15px 6px;border-radius:14px;border:1.5px solid rgba(120,205,255,.55);color:#dff1ff;text-decoration:none;font:600 16px/1.2 inherit;font-family:inherit;background:none}.g .ap{display:none}.i .g .ap{display:block}button{width:100%;margin-top:10px;border-color:rgba(160,185,225,.35)}</style>
<body><main><img class="lg" src="${IMG}logo.png" alt="AVENTOR" width="190">${corpo}</main>
<script>(function(){var u=navigator.userAgent;if(/iPhone|iPad|iPod|Macintosh/.test(u))document.body.className='i';
var b=document.getElementById('c');if(b)b.onclick=function(){var t=b.dataset.c;function ok(){b.textContent=b.dataset.k}if(navigator.clipboard)navigator.clipboard.writeText(t).then(ok,function(){});}})()</script></body></html>`;
  return new Response(html, { status: ok ? 200 : 404, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; img-src https://raw.githubusercontent.com; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'" } });
}
