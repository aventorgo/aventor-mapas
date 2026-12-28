/* AVENTOR – "Convide seu amigo" (22/12/2026, utilizador: "Crie um especial de convite em cada perfil do app… link para compartilhar").
   Sem dias nem prémios (v49, 28/12/2026, utilizador: "O link de indicação continua"; o app é gratuito): o convite só apresenta o app e diz quem convidou.
   Cada perfil tem um código próprio (7 letras/números). O segredo (seg) fica só no telemóvel; aqui guarda-se SHA-256(seg).
   POST /v1/convite/meu     { seg, dev, nome, tok? }  -> { cod, link, n }   cria ou lê o convite deste perfil;
        n = quantos entraram por ele; tok = sessão da conta de quem convida
   POST /v1/convite/uso     { tok }             -> { fim: true }           só para os apps até v0.104, que contavam 1 hora de uso: responde que acabou
   POST /v1/convite/ver     { cod }             -> { ok, nome }            404 se não existe (o app mostra quem convidou)
   POST /v1/convite/apagar  { seg }             -> { ok }                  (RGPD: apagar a conta apaga também o convite)
   GET  /c/<código>                             -> página do convite: baixar o app e abrir com o convite
   Contra contas falsas: cada telemóvel só conta uma vez e nunca para o convite do próprio. */
const DIA = 86400000, ALFA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', MAX_DIA = 3000;
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const sha = async t => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)));
/* só o primeiro nome, só letras: a página é pública e o nome entra no HTML */
const primeiro = x => { const m = (typeof x === 'string' ? x : '').normalize('NFC').trim().match(/^[\p{L}'’-]{1,24}/u); return m ? m[0].replace(/['’]/g, '’') : ''; };
export const normCod = c => { const m = /^([A-HJKMNP-Z2-9]{7})$/.exec(String(c || '').toUpperCase().replace(/^AV-?/, '').replace(/[\s-]/g, '')); return m ? m[1] : ''; };

let pronto = false;
export async function tabelasConvites(env) {
  if (pronto) return;
  await env.DB.batch([
    env.DB.prepare('CREATE TABLE IF NOT EXISTS convite (cod TEXT PRIMARY KEY, seg TEXT UNIQUE, nome TEXT, dev TEXT, t INTEGER, email TEXT)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS convite_t ON convite(t)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS convidado (dev TEXT PRIMARY KEY, cod TEXT, t INTEGER, ini INTEGER, ult INTEGER, ok INTEGER)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS convidado_cod ON convidado(cod)')]);
  pronto = true;
}

const contaDe = async (env, tok) => (/^[0-9a-f]{64}$/.test(tok || '') ? env.DB.prepare('SELECT email, dev FROM sessao WHERE tok=?1').bind(await sha(tok)).first() : null);
async function meu(env, b, origem) {
  const seg = typeof b.seg === 'string' ? b.seg : '', dev = typeof b.dev === 'string' ? b.dev : '', nome = primeiro(b.nome);
  if (!/^[A-Za-z0-9_-]{32,64}$/.test(seg) || !/^[A-Za-z0-9_-]{6,64}$/.test(dev)) return [{ erro: 'pedido inválido' }, 400];
  const h = await sha(seg), agora = Date.now(), ct = b.tok ? await contaDe(env, b.tok).catch(() => null) : null, email = ct ? ct.email : null;
  let r = await env.DB.prepare('SELECT cod, nome, dev, email FROM convite WHERE seg=?1').bind(h).first();
  if (!r) {
    const q = await env.DB.prepare('SELECT COUNT(*) AS n FROM convite WHERE t>=?1').bind(agora - DIA).first();
    if (q && q.n >= MAX_DIA) return [{ erro: 'Tente de novo amanhã' }, 429];   // protege a base grátis
    for (let i = 0; i < 4 && !r; i++) {
      const cod = [...crypto.getRandomValues(new Uint8Array(7))].map(x => ALFA[x % ALFA.length]).join('');
      await env.DB.prepare('INSERT OR IGNORE INTO convite(cod,seg,nome,dev,t,email) VALUES(?1,?2,?3,?4,?5,?6)').bind(cod, h, nome, dev, agora, email).run();
      r = await env.DB.prepare('SELECT cod, nome, dev FROM convite WHERE seg=?1').bind(h).first();
    }
    if (!r) return [{ erro: 'Tente de novo' }, 503];
  } else if (r.nome !== nome || r.dev !== dev || (email && r.email !== email)) await env.DB.prepare('UPDATE convite SET nome=?2, dev=?3, email=COALESCE(?4,email) WHERE seg=?1').bind(h, nome, dev, email).run();
  const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM convidado WHERE cod=?1').bind(r.cod).first();
  return [{ cod: r.cod, link: origem + '/c/' + r.cod, n: n ? n.n : 0, valeu: 0, max: 0 }];
}
async function ver(env, b) {
  const cod = normCod(b.cod), r = cod && await env.DB.prepare('SELECT nome FROM convite WHERE cod=?1').bind(cod).first();
  return r ? [{ ok: true, cod, nome: r.nome || '' }] : [{ erro: 'Convite não encontrado' }, 404];
}
async function apagar(env, b) {
  if (!/^[A-Za-z0-9_-]{32,64}$/.test(b.seg || '')) return [{ erro: 'pedido inválido' }, 400];
  await env.DB.prepare('DELETE FROM convite WHERE seg=?1').bind(await sha(b.seg)).run(); return [{ ok: true }];
}
const uso = async () => [{ fim: true, min: 60 }];
/* chamado pelo registo: marca o convite neste telemóvel (só a 1.ª vez vale). Devolve { nome } de quem convidou, ou null */
export async function usarConvite(env, codigo, dev) {
  const cod = normCod(codigo); if (!cod) return null;
  await tabelasConvites(env);
  const c = await env.DB.prepare('SELECT nome, dev FROM convite WHERE cod=?1').bind(cod).first();
  if (!c || c.dev === dev) return null;   // não existe, ou é o convite do próprio telemóvel
  const r = await env.DB.prepare('INSERT OR IGNORE INTO convidado(dev,cod,t) VALUES(?1,?2,?3)').bind(dev, cod, Date.now()).run();
  return r.meta && r.meta.changes ? { nome: c.nome || '' } : null;
}
const ROTAS = { '/v1/convite/meu': meu, '/v1/convite/ver': ver, '/v1/convite/uso': uso, '/v1/convite/apagar': apagar };
export const rotaConvites = p => ROTAS[p];
export async function tratarConvites(fn, req, env) {
  if (req.method !== 'POST') return [{ erro: 'método não suportado' }, 405];
  const txt = await req.text(); if (txt.length > 2000) return [{ erro: 'demasiado grande' }, 413];
  let b; try { b = JSON.parse(txt); } catch (e) { return [{ erro: 'JSON inválido' }, 400]; }
  if (!b || typeof b !== 'object') return [{ erro: 'JSON inválido' }, 400];
  await tabelasConvites(env);
  return fn(env, b, new URL(req.url).origin);
}

/* ---------- página /c/<código> ---------- */
const T = {
  br: { l: 'pt-BR', c: n => n ? `${n} convidou você` : 'Você foi convidado', h: 'Você é um convidado muito especial', d: '100% grátis', e: 'Estrada fica melhor com os amigos', b: 'Baixar o AVENTOR', s: ['Baixe e instale o app', 'Volte aqui e toque em “Abrir com o convite”', 'Faça seu cadastro: a festa começa'], a: 'Já instalei: abrir com o convite', k: 'Código do convite', i: 'O AVENTOR é para Android por enquanto. Abra este link em um celular Android.', x: 'Convite não encontrado', y: 'Peça um novo link a quem convidou você.' },
  pt: { l: 'pt-PT', c: n => n ? `${n} convidou-o` : 'Recebeu um convite', h: 'É um convidado muito especial', d: '100% grátis', e: 'A estrada fica melhor com os amigos', b: 'Transferir o AVENTOR', s: ['Transfira e instale a app', 'Volte aqui e toque em “Abrir com o convite”', 'Registe-se: a festa começa'], a: 'Já instalei: abrir com o convite', k: 'Código do convite', i: 'Por enquanto o AVENTOR é para Android. Abra este link num telemóvel Android.', x: 'Convite não encontrado', y: 'Peça um novo link a quem o convidou.' },
  es: { l: 'es', c: n => n ? `${n} te ha invitado` : 'Tienes una invitación', h: 'Eres un invitado muy especial', d: '100% gratis', e: 'La carretera es mejor con amigos', b: 'Descargar AVENTOR', s: ['Descarga e instala la app', 'Vuelve aquí y toca “Abrir con la invitación”', 'Regístrate: empieza la fiesta'], a: 'Ya la instalé: abrir con la invitación', k: 'Código de invitación', i: 'Por ahora AVENTOR es para Android. Abre este enlace en un teléfono Android.', x: 'Invitación no encontrada', y: 'Pide un enlace nuevo a quien te invitó.' },
  fr: { l: 'fr', c: n => n ? `${n} vous invite` : 'Vous êtes invité', h: 'Vous êtes un invité très spécial', d: '100% gratuit', e: 'La route est plus belle entre amis', b: 'Télécharger AVENTOR', s: ['Téléchargez et installez l’application', 'Revenez ici et touchez « Ouvrir avec l’invitation »', 'Inscrivez-vous : la fête commence'], a: 'Déjà installée : ouvrir avec l’invitation', k: 'Code d’invitation', i: 'Pour l’instant, AVENTOR est pour Android. Ouvrez ce lien sur un téléphone Android.', x: 'Invitation introuvable', y: 'Demandez un nouveau lien à la personne qui vous a invité.' },
  en: { l: 'en', c: n => n ? `${n} invited you` : 'You have been invited', h: 'You are a very special guest', d: '100% free', e: 'The road is better with friends', b: 'Download AVENTOR', s: ['Download and install the app', 'Come back here and tap “Open with the invitation”', 'Sign up: the party begins'], a: 'Already installed: open with the invitation', k: 'Invitation code', i: 'AVENTOR is Android only for now. Open this link on an Android phone.', x: 'Invitation not found', y: 'Ask the person who invited you for a new link.' } };
const IMG = 'https://raw.githubusercontent.com/aventorgo/aventor-mapas/main/servidor/imagens/';
const lingua = req => { const a = (req.headers.get('Accept-Language') || 'pt-BR').toLowerCase(); return /^pt-pt/.test(a) ? 'pt' : /^pt/.test(a) ? 'br' : T[a.slice(0, 2)] ? a.slice(0, 2) : 'en'; };
export async function paginaConviteApp(path, req, env) {
  await tabelasConvites(env);
  const cod = normCod(path.slice(3).replace(/\/$/, '').slice(0, 20)), t = T[lingua(req)];
  const r = cod ? await env.DB.prepare('SELECT nome FROM convite WHERE cod=?1').bind(cod).first() : null, ok = !!r, tit = ok ? t.c(primeiro(r.nome)) : t.x;
  const sub = `${t.d}. ${t.e}.`, url = new URL(req.url).origin + '/c/' + cod;
  const corpo = ok ? `<p class="q">${tit}</p><h1>${t.h}</h1><div class="d"><b>${t.d}</b><span>${t.e}</span></div>
<div class="and"><a class="b" id="dl" href="/teste">${t.b}</a><ol>${t.s.map(x => `<li>${x}</li>`).join('')}</ol><a class="b2" href="aventor-convite://c/${cod}">${t.a}</a></div>
<p class="ios">${t.i}</p><p class="k">${t.k} <b>${cod}</b></p>` : `<h1>${t.x}</h1><p class="ios" style="display:block">${t.y}</p>`;
  const html = `<!doctype html><html lang="${t.l}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><meta name="theme-color" content="#060b1c">
<title>${tit} · AVENTOR</title><meta property="og:title" content="${tit} 🎉"><meta property="og:description" content="${ok ? sub : 'AVENTOR'}"><meta property="og:type" content="website"><meta property="og:url" content="${url}"><meta property="og:image" content="${IMG}convite.jpg"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image">
<style>*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;background:radial-gradient(120% 70% at 50% 0,#1b2f6b 0,#0a1230 45%,#060b1c 100%);color:#eef4ff;font:17px/1.45 system-ui,-apple-system,Roboto,sans-serif;overflow-x:hidden}canvas{position:fixed;inset:0;width:100%;height:100%;pointer-events:none}main{position:relative;width:100%;max-width:430px;padding:28px 22px 36px;text-align:center}.lg{width:210px;height:auto}.q{margin:22px 0 4px;font-size:19px;color:#ffd77a;font-weight:600}h1{margin:0;font-size:33px;line-height:1.12;letter-spacing:-.5px;text-wrap:balance}.d{margin:24px 0;padding:16px;border-radius:20px;background:linear-gradient(135deg,rgba(255,196,64,.2),rgba(255,120,60,.12));border:1px solid rgba(255,205,100,.55)}.d b{display:block;font-size:44px;line-height:1;color:#ffd257}.d span{display:block;margin-top:6px}.b,.b2{display:block;padding:17px;border-radius:16px;text-decoration:none;font-weight:700}.b{background:#1ea7ff;color:#04111f;font-size:19px}.b2{border:1.5px solid rgba(120,205,255,.7);color:#cfeaff}ol{text-align:left;margin:20px 0;padding-left:26px;color:#c6d6f2}li{margin:7px 0}.k{margin:22px 0 0;color:#9db3d6;font-size:15px}.k b{color:#fff;letter-spacing:2px;font-size:18px;margin-left:6px;user-select:all}.ios{display:none;color:#c6d6f2}.i .ios{display:block}.i .and{display:none}</style>
<body><canvas id="c"></canvas><main><img class="lg" src="${IMG}logo.png" alt="AVENTOR" width="210">${corpo}</main>
<script>(function(){var u=navigator.userAgent;if(/iPhone|iPad|iPod/.test(u)||(/Macintosh/.test(u)&&navigator.maxTouchPoints>1))document.body.className='i';
var d=document.getElementById('dl');if(d)d.addEventListener('click',function(){try{navigator.clipboard&&navigator.clipboard.writeText('AVENTOR AV-${cod}').catch(function(){})}catch(e){}});
if(!${ok}||matchMedia('(prefers-reduced-motion:reduce)').matches)return;
var c=document.getElementById('c'),x=c.getContext('2d'),W=c.width=innerWidth,H=c.height=innerHeight,P=[],K=['#ffd257','#1ea7ff','#ff6b5e','#7dffb0','#c79bff'],t0=0,nx=0,n=0,l=0;
function f(t){if(!t0)t0=l=t;var dt=Math.min(.05,(t-l)/1000);l=t;t-=t0;if(t>nx&&n<9){n++;nx=t+450+Math.random()*300;var a=W*(.12+.76*Math.random()),b=H*(.08+.3*Math.random()),k=K[n%5];for(var i=0;i<46;i++){var g=i/46*6.283,v=70+Math.random()*110;P.push([a,b,Math.cos(g)*v,Math.sin(g)*v,1,k])}}
x.clearRect(0,0,W,H);P=P.filter(function(p){p[2]*=1-1.4*dt;p[3]=p[3]*(1-1.4*dt)+70*dt;p[0]+=p[2]*dt;p[1]+=p[3]*dt;p[4]-=dt*.7;if(p[4]<=0)return false;x.globalAlpha=p[4];x.fillStyle=p[5];x.fillRect(p[0]-1.5,p[1]-1.5,3,3);return true});if(P.length||n<9)requestAnimationFrame(f);else x.clearRect(0,0,W,H)}requestAnimationFrame(f)})()</script></body></html>`;
  return new Response(html, { status: ok ? 200 : 404, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
}
