var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// amigos.js
var VIS = /* @__PURE__ */ new Set(["invisivel", "amigos", "todos"]);
var RTIPOS = /* @__PURE__ */ new Set(["Furto de carga", "Pessoas a tentar entrar no cami\xE3o", "Parque inseguro", "Assalto", "Estrada perigosa", "Outro"]);
var DIA = 864e5;
var s = /* @__PURE__ */ __name((x, n) => typeof x === "string" ? x.trim().slice(0, n) : "", "s");
var okLL = /* @__PURE__ */ __name((ll) => Array.isArray(ll) && ll.length === 2 && isFinite(ll[0]) && isFinite(ll[1]) && Math.abs(ll[0]) <= 180 && Math.abs(ll[1]) <= 90, "okLL");
var nickOk = /* @__PURE__ */ __name((n) => /^[a-z0-9._]{3,24}$/.test(n), "nickOk");
var normNick = /* @__PURE__ */ __name((n) => s(n, 30).replace(/^@/, "").toLowerCase(), "normNick");
var formas = /* @__PURE__ */ __name((x) => {
  let t = s(x, 200);
  const m = /\/(?:a|amigo)\/([^/?#\s]+)/.exec(t);
  if (m) {
    try {
      t = decodeURIComponent(m[1]);
    } catch (e) {
      t = m[1];
    }
  }
  t = t.toLowerCase();
  return [.../* @__PURE__ */ new Set([t.normalize("NFD").replace(/[^a-z0-9._]/g, "").slice(0, 24), t.normalize("NFC").replace(/[^a-z0-9._]/g, "").slice(0, 24)])].filter(nickOk);
}, "formas");
var km = /* @__PURE__ */ __name((a, b) => {
  const R = 6371, r = Math.PI / 180, dl = (b[1] - a[1]) * r, dn = (b[0] - a[0]) * r;
  const h = Math.sin(dl / 2) ** 2 + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin(dn / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}, "km");
async function sha(t) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t));
  return [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, "0")).join("");
}
__name(sha, "sha");
var pronto = false;
async function tabelasAmigos(env) {
  if (pronto) return;
  await env.DB.batch([
    env.DB.prepare("CREATE TABLE IF NOT EXISTS us (dev TEXT PRIMARY KEY, hash TEXT NOT NULL, nick TEXT UNIQUE, nome TEXT, cor TEXT, vis TEXT DEFAULT 'invisivel', la REAL, lo REAL, mov INTEGER, vel INTEGER, pt INTEGER, t INTEGER)"),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS us_pos ON us(vis, la)"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS am (a TEXT NOT NULL, b TEXT NOT NULL, estado TEXT NOT NULL, t INTEGER, PRIMARY KEY (a, b))"),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS am_b ON am(b, estado)"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS msg (id INTEGER PRIMARY KEY AUTOINCREMENT, de TEXT, para TEXT, t TEXT, at INTEGER, ent INTEGER)"),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS msg_para ON msg(para, id)"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS midia (id INTEGER PRIMARY KEY, de TEXT, para TEXT, tipo TEXT, dur INTEGER, dados TEXT, at INTEGER, lida INTEGER)"),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS midia_de ON midia(de, at)"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS risco (id INTEGER PRIMARY KEY AUTOINCREMENT, dev TEXT, tipo TEXT, txt TEXT, area TEXT, la REAL, lo REAL, at INTEGER, util INTEGER DEFAULT 0, denun INTEGER DEFAULT 0)"),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS risco_pos ON risco(la, at)"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS rvoto (id INTEGER, dev TEXT, k TEXT, PRIMARY KEY (id, dev, k))")
  ]);
  pronto = true;
}
__name(tabelasAmigos, "tabelasAmigos");
async function quem(env, b, registar2) {
  const dev = s(b.dev, 64), chave = s(b.chave, 128);
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(dev) || chave.length < 32) return null;
  const h = await sha(dev + ":" + chave);
  const u = await env.DB.prepare("SELECT * FROM us WHERE dev=?1").bind(dev).first();
  if (u) return u.hash === h ? u : null;
  if (!registar2) return null;
  await env.DB.prepare("INSERT INTO us(dev,hash,vis,t) VALUES(?1,?2,'invisivel',?3)").bind(dev, h, Date.now()).run();
  return { dev, hash: h, nick: null, vis: "invisivel" };
}
__name(quem, "quem");
var porNick = /* @__PURE__ */ __name((env, n) => env.DB.prepare("SELECT dev,nick,nome,cor,vis,la,lo,mov,vel,pt FROM us WHERE nick=?1").bind(n).first(), "porNick");
var achar = /* @__PURE__ */ __name(async (env, x) => {
  const f = formas(x);
  for (const n of f) {
    const o = await porNick(env, n);
    if (o) return o;
  }
  for (const n of f) {
    const k = n.replace(/[._]/g, "");
    if (k.length < 3) continue;
    const r = (await env.DB.prepare("SELECT dev,nick,nome,cor,vis,la,lo,mov,vel,pt FROM us WHERE replace(replace(nick,'.',''),'_','')=?1 LIMIT 2").bind(k).all()).results || [];
    if (r.length === 1) return r[0];
  }
  return null;
}, "achar");
async function perfil(env, b, u) {
  const nick = normNick(b.nick);
  if (!nickOk(nick)) return [{ erro: "@apelido: 3-24 letras min\xFAsculas, n\xFAmeros, ponto ou _" }, 400];
  const vis = VIS.has(b.vis) ? b.vis : u.vis || "invisivel";
  const outro = await porNick(env, nick);
  if (outro && outro.dev !== u.dev) return [{ erro: "@apelido j\xE1 existe", nick }, 409];
  await env.DB.prepare("UPDATE us SET nick=?2, nome=?3, cor=?4, vis=?5, t=?6 WHERE dev=?1").bind(u.dev, nick, s(b.nome, 40) || nick, /^#[0-9a-fA-F]{6}$/.test(b.cor) ? b.cor : "#2f8fe8", vis, Date.now()).run();
  if (vis === "invisivel") await env.DB.prepare("UPDATE us SET la=NULL, lo=NULL WHERE dev=?1").bind(u.dev).run();
  return [{ ok: true, nick, vis }];
}
__name(perfil, "perfil");
async function sync(env, b, u) {
  const agora = Date.now(), st = [];
  if (u.vis !== "invisivel" && okLL(b.ll)) st.push(env.DB.prepare("UPDATE us SET la=?2, lo=?3, mov=?4, vel=?5, pt=?6 WHERE dev=?1").bind(u.dev, +(+b.ll[1]).toFixed(5), +(+b.ll[0]).toFixed(5), b.mov ? 1 : 0, Math.max(0, Math.min(200, Math.round(+b.vel || 0))), agora));
  const am = (await env.DB.prepare("SELECT u.dev,u.nick,u.nome,u.cor,u.vis,u.la,u.lo,u.mov,u.vel,u.pt FROM am JOIN us u ON u.dev=am.b WHERE am.a=?1 AND am.estado='amigos'").bind(u.dev).all()).results || [];
  const devs = new Map(am.map((f) => [f.nick, f.dev]));
  const msgs = Array.isArray(b.msgs) ? b.msgs.slice(0, 20) : [], nao = [];
  for (const m of msgs) {
    const para = devs.get(normNick(m && m.para)), t = s(m && m.t, 500);
    if (!para && t) nao.push(normNick(m.para));
    if (para && t) st.push(env.DB.prepare("INSERT INTO msg(de,para,t,at) VALUES(?1,?2,?3,?4)").bind(u.dev, para, t, agora));
  }
  if (st.length) await env.DB.batch(st);
  const euVisivel = u.vis !== "invisivel";
  const amigos = am.map((f) => ({ nick: f.nick, nome: f.nome, cor: f.cor, ll: euVisivel && f.vis !== "invisivel" && f.la != null && agora - f.pt < DIA ? [f.lo, f.la] : null, mov: !!f.mov, vel: f.vel || 0, at: f.pt || 0 }));
  const pr = (await env.DB.prepare("SELECT am.a AS x, am.b AS y, u1.nick AS n1, u1.nome AS m1, u2.nick AS n2, u2.nome AS m2 FROM am JOIN us u1 ON u1.dev=am.a JOIN us u2 ON u2.dev=am.b WHERE am.estado='pedido' AND (am.a=?1 OR am.b=?1)").bind(u.dev).all()).results || [];
  const pedidos = pr.map((p) => p.x === u.dev ? { nick: p.n2, nome: p.m2, out: true } : { nick: p.n1, nome: p.m1, out: false });
  const desde = Math.max(0, Math.floor(+b.desde || 0));
  const mr = (await env.DB.prepare("SELECT m.id,u.nick AS de,m.t,m.at,x.tipo AS m,x.dur FROM msg m JOIN us u ON u.dev=m.de LEFT JOIN midia x ON x.id=m.id WHERE m.para=?1 AND m.id>?2 ORDER BY m.id LIMIT 200").bind(u.dev, desde).all()).results || [];
  if (mr.length) await env.DB.prepare("UPDATE msg SET ent=?3 WHERE para=?1 AND id<=?2 AND ent IS NULL").bind(u.dev, mr[mr.length - 1].id, agora).run();
  return [{ amigos, pedidos, msgs: mr, agora, nao: [...new Set(nao)] }];
}
__name(sync, "sync");
var MAX_MIDIA = 7e5;
var MIDIA_DIA = 60;
var MIDIA_TOTAL = 480;
var MAX_PDF = 13e5;
var PDF_TOTAL = 90;
var TIPOS = { voz: [/^data:audio\/(mp4|webm|ogg|aac|mpeg)(;codecs=[a-z0-9.,"]+)?;base64,/, "\u{1F3A4} Mensagem de voz"], foto: [/^data:image\/jpeg;base64,/, "\u{1F4F7} Foto"], pdf: [/^data:application\/pdf;base64,JVBERi/, "\u{1F4C4} ficheiro.pdf"] };
async function midia(env, b, u) {
  const T = Object.hasOwn(TIPOS, b.tipo) ? TIPOS[b.tipo] : null, dados = typeof b.dados === "string" ? b.dados : "";
  if (!T || !T[0].test(dados.slice(0, 80)) || !/^[A-Za-z0-9+/=]+$/.test(dados.slice(dados.indexOf(";base64,") + 8))) return [{ erro: "ficheiro inv\xE1lido" }, 400];
  const pdf = b.tipo === "pdf", nome = pdf && s(b.nome, 80).replace(/[\u0000-\u001f<>]/g, ""), txt = nome ? "\u{1F4C4} " + nome : T[1];
  if (dados.length > (pdf ? MAX_PDF : MAX_MIDIA)) return [{ erro: "demasiado grande" }, 413];
  const o = await porNick(env, normNick(b.para)), a = o && await env.DB.prepare("SELECT 1 AS x FROM am WHERE a=?1 AND b=?2 AND estado='amigos'").bind(u.dev, o.dev).first();
  if (!a) return [{ erro: "s\xF3 para amigos" }, 403];
  const agora = Date.now(), n = await env.DB.prepare("SELECT (SELECT COUNT(*) FROM midia WHERE de=?1 AND at>?2) AS eu, (SELECT COUNT(*) FROM midia WHERE (tipo='pdf')=?3) AS tudo").bind(u.dev, agora - DIA, pdf ? 1 : 0).first();
  if (n.eu >= MIDIA_DIA) return [{ erro: "demasiados \xE1udios e fotos hoje" }, 429];
  if (n.tudo >= (pdf ? PDF_TOTAL : MIDIA_TOTAL)) return [{ erro: "servidor cheio, tente mais tarde" }, 503];
  const r = await env.DB.batch([
    env.DB.prepare("INSERT INTO msg(de,para,t,at) VALUES(?1,?2,?3,?4)").bind(u.dev, o.dev, txt, agora),
    env.DB.prepare("INSERT INTO midia(id,de,para,tipo,dur,dados,at) VALUES(last_insert_rowid(),?1,?2,?3,?4,?5,?6)").bind(u.dev, o.dev, b.tipo, Math.max(0, Math.min(600, Math.round(+b.dur || 0))), dados, agora)
  ]);
  return [{ ok: true, id: r[0].meta.last_row_id }];
}
__name(midia, "midia");
async function midiaLer(env, b, u) {
  const id = Math.floor(+b.id);
  if (!id) return [{ erro: "id" }, 400];
  const x = await env.DB.prepare("SELECT tipo,dur,dados,lida FROM midia WHERE id=?1 AND para=?2").bind(id, u.dev).first();
  if (!x) return [{ erro: "j\xE1 n\xE3o existe" }, 404];
  if (!x.lida) await env.DB.prepare("UPDATE midia SET lida=?2 WHERE id=?1").bind(id, Date.now()).run();
  return [{ tipo: x.tipo, dur: x.dur, dados: x.dados }];
}
__name(midiaLer, "midiaLer");
async function pedido(env, b, u) {
  if (!u.nick) return [{ erro: "escolha primeiro o seu @apelido" }, 400];
  const o = await achar(env, b.nick);
  if (!o) return [{ erro: "@apelido n\xE3o encontrado" }, 404];
  if (o.dev === u.dev) return [{ erro: "\xE9 o seu pr\xF3prio @apelido" }, 400];
  const inv = await env.DB.prepare("SELECT estado FROM am WHERE a=?1 AND b=?2").bind(o.dev, u.dev).first();
  if (inv && inv.estado === "amigos") return [{ ok: true, estado: "amigos" }];
  if (inv && inv.estado === "pedido") {
    await amizade(env, u.dev, o.dev);
    return [{ ok: true, estado: "amigos" }];
  }
  const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM am WHERE a=?1 AND estado='pedido' AND t>?2").bind(u.dev, Date.now() - DIA).first();
  if (n && n.n >= 30) return [{ erro: "demasiados pedidos hoje" }, 429];
  await env.DB.prepare("INSERT INTO am(a,b,estado,t) VALUES(?1,?2,'pedido',?3) ON CONFLICT(a,b) DO NOTHING").bind(u.dev, o.dev, Date.now()).run();
  return [{ ok: true, estado: "pedido" }];
}
__name(pedido, "pedido");
var amizade = /* @__PURE__ */ __name((env, a, b) => env.DB.batch([
  env.DB.prepare("INSERT INTO am(a,b,estado,t) VALUES(?1,?2,'amigos',?3) ON CONFLICT(a,b) DO UPDATE SET estado='amigos', t=?3").bind(a, b, Date.now()),
  env.DB.prepare("INSERT INTO am(a,b,estado,t) VALUES(?1,?2,'amigos',?3) ON CONFLICT(a,b) DO UPDATE SET estado='amigos', t=?3").bind(b, a, Date.now())
]), "amizade");
async function responder(env, b, u) {
  const o = await porNick(env, normNick(b.nick));
  if (!o) return [{ erro: "@apelido n\xE3o encontrado" }, 404];
  const p = await env.DB.prepare("SELECT 1 AS x FROM am WHERE a=?1 AND b=?2 AND estado='pedido'").bind(o.dev, u.dev).first();
  if (!p) return [{ erro: "sem pedido" }, 404];
  if (b.aceitar) await amizade(env, u.dev, o.dev);
  else await env.DB.prepare("DELETE FROM am WHERE a=?1 AND b=?2").bind(o.dev, u.dev).run();
  return [{ ok: true }];
}
__name(responder, "responder");
async function remover(env, b, u) {
  const o = await porNick(env, normNick(b.nick));
  if (!o) return [{ ok: true }];
  if (b.so === "pedido") {
    await env.DB.prepare("DELETE FROM am WHERE a=?1 AND b=?2 AND estado='pedido'").bind(u.dev, o.dev).run();
    const f = await env.DB.prepare("SELECT 1 AS x FROM am WHERE a=?1 AND b=?2 AND estado='amigos'").bind(u.dev, o.dev).first();
    return [{ ok: true, estado: f ? "amigos" : "nada" }];
  }
  await env.DB.prepare("DELETE FROM am WHERE (a=?1 AND b=?2) OR (a=?2 AND b=?1)").bind(u.dev, o.dev).run();
  return [{ ok: true }];
}
__name(remover, "remover");
async function procurar(env, b, u) {
  if (s(b.nick, 200)) {
    const o = await achar(env, b.nick);
    return [{ r: o && o.dev !== u.dev ? [{ nick: o.nick, nome: o.nome }] : [] }];
  }
  if (!okLL(b.ll)) return [{ erro: "falta nick ou ll" }, 400];
  const la = +b.ll[1], lo = +b.ll[0], dla = 0.46, dlo = 0.46 / Math.max(0.2, Math.cos(la * Math.PI / 180));
  const rs = (await env.DB.prepare("SELECT nick,nome,la,lo FROM us WHERE vis='todos' AND la BETWEEN ?1 AND ?2 AND lo BETWEEN ?3 AND ?4 AND pt>?5 AND dev<>?6 LIMIT 100").bind(la - dla, la + dla, lo - dlo, lo + dlo, Date.now() - DIA, u.dev).all()).results || [];
  const r = rs.map((x) => ({ nick: x.nick, nome: x.nome, km: Math.max(1, Math.round(km([lo, la], [x.lo, x.la]))) })).filter((x) => x.km <= 50).sort((a, c) => a.km - c.km).slice(0, 30);
  return [{ r }];
}
__name(procurar, "procurar");
async function apagar(env, b, u) {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM am WHERE a=?1 OR b=?1").bind(u.dev),
    env.DB.prepare("DELETE FROM msg WHERE de=?1 OR para=?1").bind(u.dev),
    env.DB.prepare("DELETE FROM midia WHERE de=?1 OR para=?1").bind(u.dev),
    env.DB.prepare("DELETE FROM risco WHERE dev=?1").bind(u.dev),
    env.DB.prepare("DELETE FROM us WHERE dev=?1").bind(u.dev)
  ]);
  return [{ ok: true }];
}
__name(apagar, "apagar");
async function riscoNovo(env, b, u) {
  const tipo = RTIPOS.has(b.tipo) ? b.tipo : "Outro", txt = s(b.txt, 280);
  if (!txt || !okLL(b.ll)) return [{ erro: "falta texto ou posi\xE7\xE3o" }, 400];
  const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM risco WHERE dev=?1 AND at>?2").bind(u.dev, Date.now() - DIA).first();
  if (n && n.n >= 10) return [{ erro: "demasiados avisos hoje" }, 429];
  const r = await env.DB.prepare("INSERT INTO risco(dev,tipo,txt,area,la,lo,at) VALUES(?1,?2,?3,?4,?5,?6,?7)").bind(u.dev, tipo, txt, s(b.area, 80), +(+b.ll[1]).toFixed(3), +(+b.ll[0]).toFixed(3), Date.now()).run();
  return [{ ok: true, id: r.meta.last_row_id }];
}
__name(riscoNovo, "riscoNovo");
async function riscoVer(env, b, u) {
  if (!okLL(b.ll)) return [{ erro: "falta posi\xE7\xE3o" }, 400];
  const la = +b.ll[1], lo = +b.ll[0], dla = 0.9, dlo = 0.9 / Math.max(0.2, Math.cos(la * Math.PI / 180));
  const rs = (await env.DB.prepare("SELECT r.id,r.tipo,r.txt,r.area,r.at,r.util,r.dev,u.nick FROM risco r LEFT JOIN us u ON u.dev=r.dev WHERE r.la BETWEEN ?1 AND ?2 AND r.lo BETWEEN ?3 AND ?4 AND r.at>?5 AND r.denun<3 ORDER BY r.at DESC LIMIT 50").bind(la - dla, la + dla, lo - dlo, lo + dlo, Date.now() - 7 * DIA).all()).results || [];
  return [{ r: rs.map((x) => ({ id: x.id, tipo: x.tipo, txt: x.txt, area: x.area, at: x.at, by: x.nick ? "@" + x.nick : "motorista", util: x.util, meu: x.dev === u.dev })) }];
}
__name(riscoVer, "riscoVer");
async function riscoVoto(env, b, u, k) {
  const id = Math.floor(+b.id);
  if (!id) return [{ erro: "id" }, 400];
  const r = await env.DB.prepare("INSERT INTO rvoto(id,dev,k) VALUES(?1,?2,?3) ON CONFLICT DO NOTHING").bind(id, u.dev, k).run();
  if (r.meta.changes) await env.DB.prepare(k === "u" ? "UPDATE risco SET util=util+1 WHERE id=?1" : "UPDATE risco SET denun=denun+1 WHERE id=?1").bind(id).run();
  return [{ ok: true }];
}
__name(riscoVoto, "riscoVoto");
var ROTAS = {
  "/v1/amigos/perfil": perfil,
  "/v1/amigos/sync": sync,
  "/v1/amigos/pedido": pedido,
  "/v1/amigos/responder": responder,
  "/v1/amigos/remover": remover,
  "/v1/amigos/procurar": procurar,
  "/v1/amigos/apagar": apagar,
  "/v1/amigos/midia": midia,
  "/v1/amigos/midia/ler": midiaLer,
  "/v1/riscos": riscoNovo,
  "/v1/riscos/ver": riscoVer,
  "/v1/riscos/util": /* @__PURE__ */ __name((e, b, u) => riscoVoto(e, b, u, "u"), "/v1/riscos/util"),
  "/v1/riscos/denunciar": /* @__PURE__ */ __name((e, b, u) => riscoVoto(e, b, u, "d"), "/v1/riscos/denunciar")
};
var rotaAmigos = /* @__PURE__ */ __name((p) => ROTAS[p], "rotaAmigos");
async function tratarAmigos(fn, path, req, env) {
  if (req.method !== "POST") return [{ erro: "use POST" }, 405];
  const txt = await req.text();
  if (txt.length > (path === "/v1/amigos/midia" ? MAX_PDF + 2e3 : 2e4)) return [{ erro: "demasiado grande" }, 413];
  let b;
  try {
    b = JSON.parse(txt);
  } catch (e) {
    return [{ erro: "JSON inv\xE1lido" }, 400];
  }
  if (!b || typeof b !== "object") return [{ erro: "JSON inv\xE1lido" }, 400];
  await tabelasAmigos(env);
  const u = await quem(env, b, path === "/v1/amigos/perfil" || path === "/v1/riscos");
  if (!u) return [{ erro: "telem\xF3vel n\xE3o reconhecido" }, 401];
  if (path.startsWith("/v1/amigos/") && path !== "/v1/amigos/perfil" && path !== "/v1/amigos/apagar" && !u.nick) return [{ erro: "escolha primeiro o seu @apelido" }, 400];
  return fn(env, b, u);
}
__name(tratarAmigos, "tratarAmigos");
async function limparAmigos(env) {
  await tabelasAmigos(env);
  const a = Date.now();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM msg WHERE (ent IS NOT NULL AND ent < ?1) OR at < ?2").bind(a - 30 * DIA, a - 60 * DIA),
    env.DB.prepare("DELETE FROM midia WHERE (lida IS NOT NULL AND lida < ?1) OR at < ?2").bind(a - DIA, a - 14 * DIA),
    env.DB.prepare("DELETE FROM risco WHERE at < ?1").bind(a - 8 * DIA),
    env.DB.prepare("DELETE FROM rvoto WHERE id NOT IN (SELECT id FROM risco)"),
    env.DB.prepare("UPDATE us SET la=NULL, lo=NULL WHERE pt < ?1").bind(a - 2 * DIA)
  ]);
}
__name(limparAmigos, "limparAmigos");
var CONV = {
  pt: ["convidou voc\xEA para o AVENTOR", "Instale o app", "No app, abra Amigos e escolha o seu apelido", "Procure por", "Baixar o AVENTOR (Android)", "Convite inv\xE1lido"],
  es: ["te ha invitado a AVENTOR", "Instala la app", "En la app, abre Amigos y elige tu apodo", "Busca", "Descargar AVENTOR (Android)", "Invitaci\xF3n no v\xE1lida"],
  en: ["invited you to AVENTOR", "Install the app", "In the app, open Friends and choose your nickname", "Search for", "Download AVENTOR (Android)", "Invalid invitation"]
};
function paginaConvite(path, req) {
  const l = (req.headers.get("Accept-Language") || "pt").slice(0, 2).toLowerCase(), g = CONV[l] ? l : "en", T = CONV[g];
  let n = "";
  try {
    n = normNick(decodeURIComponent(path.slice(3).replace(/\/$/, "")));
  } catch (e) {
  }
  const ok = nickOk(n);
  const corpo2 = ok ? `<h1>@${n}</h1><p>${T[0]}</p><ol><li>${T[1]}</li><li>${T[2]}</li><li>${T[3]} <b>@${n}</b></li></ol><a href="/teste">${T[4]}</a>` : `<h1>${T[5]}</h1>`;
  return new Response(
    `<!doctype html><html lang="${g}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>AVENTOR</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#07101f;color:#eaf2ff;font:18px/1.5 system-ui,sans-serif}main{max-width:380px;padding:28px}h1{margin:0;color:#35c8ff;font-size:32px;overflow-wrap:anywhere}p{margin:4px 0 20px}ol{padding-left:22px}li{margin:8px 0}a{display:block;margin-top:26px;padding:16px;border-radius:14px;background:#1689e0;color:#fff;text-align:center;text-decoration:none;font-weight:700}</style><main>${corpo2}</main></html>`,
    { status: ok ? 200 : 404, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } }
  );
}
__name(paginaConvite, "paginaConvite");

// portoes.js
var GD = 2e-3;
var GP = 3e-4;
var okLL2 = /* @__PURE__ */ __name((ll) => Array.isArray(ll) && ll.length === 2 && isFinite(ll[0]) && isFinite(ll[1]) && Math.abs(ll[0]) <= 180 && Math.abs(ll[1]) <= 90, "okLL");
var km2 = /* @__PURE__ */ __name((a, b) => {
  const R = 6371, r = Math.PI / 180, dl = (b[1] - a[1]) * r, dn = (b[0] - a[0]) * r;
  const h = Math.sin(dl / 2) ** 2 + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin(dn / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}, "km");
var pronto2 = false;
async function tabelasPortoes(env) {
  if (pronto2) return;
  await env.DB.batch([
    env.DB.prepare("CREATE TABLE IF NOT EXISTS portao (dla INTEGER, dlo INTEGER, pla INTEGER, plo INTEGER, dev TEXT, la REAL, lo REAL, m INTEGER, nome TEXT, t INTEGER, PRIMARY KEY (dla, dlo, pla, plo, dev))"),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS portao_d ON portao(dla, dlo)")
  ]);
  pronto2 = true;
}
__name(tabelasPortoes, "tabelasPortoes");
async function postPortoes(req, env) {
  const txt = await req.text();
  if (txt.length > 5e4) return [{ erro: "demasiado grande" }, 413];
  let b;
  try {
    b = JSON.parse(txt);
  } catch (e) {
    return [{ erro: "JSON inv\xE1lido" }, 400];
  }
  const dev = typeof b.dev === "string" ? b.dev.slice(0, 64) : "";
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(dev)) return [{ erro: "dev inv\xE1lido" }, 400];
  await tabelasPortoes(env);
  const agora = Date.now(), st = [];
  for (const p of Array.isArray(b.p) ? b.p.slice(0, 50) : []) {
    if (!p || !okLL2(p.ll) || !okLL2(p.dest)) continue;
    const ll = [+p.ll[0], +p.ll[1]], d = [+p.dest[0], +p.dest[1]];
    if (km2(ll, d) > 0.7) continue;
    const m = p.m ? 1 : 0, t = Math.min(isFinite(p.t) ? Math.floor(p.t) : agora, agora), nome = typeof p.nome === "string" ? p.nome.slice(0, 60) : "";
    st.push(env.DB.prepare("INSERT INTO portao(dla,dlo,pla,plo,dev,la,lo,m,nome,t) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10) ON CONFLICT(dla,dlo,pla,plo,dev) DO UPDATE SET la=excluded.la, lo=excluded.lo, m=MAX(portao.m, excluded.m), nome=CASE WHEN excluded.nome<>'' THEN excluded.nome ELSE portao.nome END, t=excluded.t").bind(Math.round(d[1] / GD), Math.round(d[0] / GD), Math.round(ll[1] / GP), Math.round(ll[0] / GP), dev, +ll[1].toFixed(6), +ll[0].toFixed(6), m, nome, t));
  }
  if (st.length) await env.DB.batch(st);
  return [{ ok: true, gravados: st.length }];
}
__name(postPortoes, "postPortoes");
async function getPortoes(url, env) {
  const v = (url.searchParams.get("ll") || "").split(",").map(Number);
  if (!okLL2(v)) return [{ erro: "ll=lon,lat" }, 400];
  await tabelasPortoes(env);
  const dla = Math.round(v[1] / GD), dlo = Math.round(v[0] / GD);
  const rs = (await env.DB.prepare("SELECT pla, plo, COUNT(DISTINCT dev) AS n, SUM(m) AS m, AVG(la) AS la, AVG(lo) AS lo, MAX(t) AS t, MAX(nome) AS nome FROM portao WHERE dla BETWEEN ?1 AND ?2 AND dlo BETWEEN ?3 AND ?4 GROUP BY pla, plo").bind(dla - 3, dla + 3, dlo - 3, dlo + 3).all()).results || [];
  const p = rs.map((r) => ({ ll: [+r.lo.toFixed(6), +r.la.toFixed(6)], n: r.n, m: r.m, nome: r.nome || "", t: r.t })).filter((r) => (r.m >= 1 || r.n >= 2) && km2(r.ll, v) <= 0.7).sort((a, b) => b.m * 3 + b.n - (a.m * 3 + a.n) || b.t - a.t).slice(0, 5);
  return [{ p }];
}
__name(getPortoes, "getPortoes");
async function limparPortoes(env) {
  await tabelasPortoes(env);
  await env.DB.prepare("DELETE FROM portao WHERE t < ?1").bind(Date.now() - 730 * 864e5).run();
}
__name(limparPortoes, "limparPortoes");

// contas.js
var DIA2 = 864e5;
var CORREIO = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,24}$/;
var hex = /* @__PURE__ */ __name((b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join(""), "hex");
var sha2 = /* @__PURE__ */ __name(async (t) => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t))), "sha");
var aleat = /* @__PURE__ */ __name((n) => hex(crypto.getRandomValues(new Uint8Array(n))), "aleat");
var igual = /* @__PURE__ */ __name((a, b) => {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}, "igual");
var s2 = /* @__PURE__ */ __name((x, n) => typeof x === "string" ? x.trim().slice(0, n) : "", "s");
var pronto3 = false;
async function tabelasContas(env) {
  if (pronto3) return;
  await env.DB.batch([
    env.DB.prepare("CREATE TABLE IF NOT EXISTS conta (email TEXT PRIMARY KEY, nome TEXT, sal TEXT, hash TEXT, dev TEXT, criado INTEGER, ate INTEGER, ult INTEGER, falhas INTEGER DEFAULT 0, bloq INTEGER DEFAULT 0)"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS disp (dev TEXT PRIMARY KEY, inicio INTEGER)"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS sessao (tok TEXT PRIMARY KEY, email TEXT, dev TEXT, t INTEGER)"),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS sessao_email ON sessao(email)")
  ]);
  pronto3 = true;
}
__name(tabelasContas, "tabelasContas");
var dias = /* @__PURE__ */ __name((env) => {
  const d = parseInt(env.TESTE_DIAS || "30", 10);
  return d > 0 && d < 3650 ? d : 30;
}, "dias");
var VIT_SAL = "f1a9ecb830f907998fe49fb2b8fed025";
var VITALICIOS = /* @__PURE__ */ new Set(["259da1353d63e9c5c9d3f2d8efc70ad65b7d524b107a17e4df86a0a974f074b6"]);
var fimDe = /* @__PURE__ */ __name(async (email, ate) => VITALICIOS.has(await sha2(VIT_SAL + email)) ? 0 : ate, "fimDe");
async function sessao(env, email, dev) {
  const tok = aleat(32);
  await env.DB.prepare("INSERT INTO sessao(tok,email,dev,t) VALUES(?1,?2,?3,?4)").bind(await sha2(tok), email, dev, Date.now()).run();
  return tok;
}
__name(sessao, "sessao");
async function quem2(env, tok) {
  if (!/^[0-9a-f]{64}$/.test(tok || "")) return null;
  const r = await env.DB.prepare("SELECT s.email AS email, c.ate AS ate FROM sessao s JOIN conta c ON c.email=s.email WHERE s.tok=?1").bind(await sha2(tok)).first();
  return r || null;
}
__name(quem2, "quem");
function ler(b) {
  const email = s2(b.email, 254).toLowerCase(), h = s2(b.h, 64), dev = s2(b.dev, 64);
  if (!CORREIO.test(email)) return [null, "E-mail inv\xE1lido"];
  if (!/^[0-9a-f]{64}$/.test(h)) return [null, "Palavra-passe inv\xE1lida"];
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(dev)) return [null, "Telem\xF3vel n\xE3o identificado"];
  return [{ email, h, dev }, null];
}
__name(ler, "ler");
async function registar(env, b) {
  const [d, e] = ler(b);
  if (e) return [{ erro: e }, 400];
  const ja = await env.DB.prepare("SELECT email FROM conta WHERE email=?1").bind(d.email).first();
  if (ja) return [{ erro: "Este e-mail j\xE1 tem conta. Use Entrar." }, 409];
  const agora = Date.now();
  await env.DB.prepare("INSERT OR IGNORE INTO disp(dev,inicio) VALUES(?1,?2)").bind(d.dev, agora).run();
  const dp = await env.DB.prepare("SELECT inicio FROM disp WHERE dev=?1").bind(d.dev).first();
  const ate = (dp ? dp.inicio : agora) + dias(env) * DIA2, sal = aleat(16);
  await env.DB.prepare("INSERT INTO conta(email,nome,sal,hash,dev,criado,ate,ult) VALUES(?1,?2,?3,?4,?5,?6,?7,?6)").bind(d.email, s2(b.nome, 80), sal, await sha2(sal + d.h), d.dev, agora, ate).run();
  return [{ tok: await sessao(env, d.email, d.dev), ate: await fimDe(d.email, ate), agora, email: d.email }];
}
__name(registar, "registar");
async function entrar(env, b) {
  const [d, e] = ler(b);
  if (e) return [{ erro: e }, 400];
  const c = await env.DB.prepare("SELECT * FROM conta WHERE email=?1").bind(d.email).first(), agora = Date.now();
  if (!c) return [{ erro: "E-mail ou palavra-passe errados" }, 401];
  if (c.bloq > agora) return [{ erro: "Muitas tentativas. Tente de novo daqui a 15 minutos." }, 429];
  if (!igual(await sha2(c.sal + d.h), c.hash)) {
    const f = (c.falhas || 0) + 1;
    await env.DB.prepare("UPDATE conta SET falhas=?2, bloq=?3 WHERE email=?1").bind(d.email, f >= 5 ? 0 : f, f >= 5 ? agora + 15 * 6e4 : 0).run();
    return [{ erro: "E-mail ou palavra-passe errados" }, 401];
  }
  await env.DB.prepare("UPDATE conta SET falhas=0, bloq=0, ult=?2 WHERE email=?1").bind(d.email, agora).run();
  return [{ tok: await sessao(env, d.email, d.dev), ate: await fimDe(d.email, c.ate), agora, email: d.email }];
}
__name(entrar, "entrar");
async function estado(env, b) {
  const q = await quem2(env, s2(b.tok, 64));
  if (!q) return [{ erro: "Sess\xE3o terminada. Entre de novo." }, 401];
  const agora = Date.now();
  await env.DB.prepare("UPDATE conta SET ult=?2 WHERE email=?1").bind(q.email, agora).run();
  return [{ ate: await fimDe(q.email, q.ate), agora, email: q.email }];
}
__name(estado, "estado");
async function sair(env, b) {
  const t = s2(b.tok, 64);
  if (/^[0-9a-f]{64}$/.test(t)) await env.DB.prepare("DELETE FROM sessao WHERE tok=?1").bind(await sha2(t)).run();
  return [{ ok: true }];
}
__name(sair, "sair");
async function apagar2(env, b) {
  const q = await quem2(env, s2(b.tok, 64));
  if (!q) return [{ erro: "Sess\xE3o terminada. Entre de novo." }, 401];
  const c = await env.DB.prepare("SELECT sal, hash FROM conta WHERE email=?1").bind(q.email).first();
  if (!c || !igual(await sha2(c.sal + s2(b.h, 64)), c.hash)) return [{ erro: "Palavra-passe errada" }, 401];
  await env.DB.batch([env.DB.prepare("DELETE FROM sessao WHERE email=?1").bind(q.email), env.DB.prepare("DELETE FROM conta WHERE email=?1").bind(q.email)]);
  return [{ ok: true }];
}
__name(apagar2, "apagar");
async function admin(env, b) {
  if (!env.ADMIN || typeof env.ADMIN !== "string" || env.ADMIN.length < 16) return [{ erro: "admin desligado" }, 403];
  if (!igual(await sha2(s2(b.segredo, 200)), await sha2(env.ADMIN))) return [{ erro: "proibido" }, 403];
  const email = s2(b.email, 254).toLowerCase(), c = await env.DB.prepare("SELECT email, nome, criado, ate, ult FROM conta WHERE email=?1").bind(email).first();
  if (!c) return [{ erro: "sem conta" }, 404];
  if (b.acao === "prolongar") {
    const n = Math.min(Math.max(parseInt(b.dias, 10) || 30, 1), 365), ate = Math.max(c.ate, Date.now()) + n * DIA2;
    await env.DB.prepare("UPDATE conta SET ate=?2 WHERE email=?1").bind(email, ate).run();
    return [{ ok: true, ate }];
  }
  if (b.acao === "apagar") {
    await env.DB.batch([env.DB.prepare("DELETE FROM sessao WHERE email=?1").bind(email), env.DB.prepare("DELETE FROM conta WHERE email=?1").bind(email)]);
    return [{ ok: true }];
  }
  return [c];
}
__name(admin, "admin");
var ROTAS2 = { "/v1/conta/registar": registar, "/v1/conta/entrar": entrar, "/v1/conta/estado": estado, "/v1/conta/sair": sair, "/v1/conta/apagar": apagar2, "/v1/conta/admin": admin };
var rotaContas = /* @__PURE__ */ __name((p) => ROTAS2[p], "rotaContas");
async function tratarContas(fn, req, env) {
  if (req.method !== "POST") return [{ erro: "m\xE9todo n\xE3o suportado" }, 405];
  const txt = await req.text();
  if (txt.length > 4e3) return [{ erro: "demasiado grande" }, 413];
  let b;
  try {
    b = JSON.parse(txt);
  } catch (e) {
    return [{ erro: "JSON inv\xE1lido" }, 400];
  }
  if (!b || typeof b !== "object") return [{ erro: "JSON inv\xE1lido" }, 400];
  await tabelasContas(env);
  return await fn(env, b);
}
__name(tratarContas, "tratarContas");
async function limparContas(env) {
  await tabelasContas(env);
  await env.DB.prepare("DELETE FROM sessao WHERE t < ?1").bind(Date.now() - 180 * DIA2).run();
}
__name(limparContas, "limparContas");

// placas.js
var G = 5e-4;
var VALIDOS = /* @__PURE__ */ new Set([10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120, 130]);
var ANO = 365 * 864e5;
var okLL3 = /* @__PURE__ */ __name((ll) => Array.isArray(ll) && ll.length === 2 && isFinite(ll[0]) && isFinite(ll[1]) && Math.abs(ll[0]) <= 180 && Math.abs(ll[1]) <= 90, "okLL");
var pronto4 = false;
async function tabelasPlacas(env) {
  if (pronto4) return;
  await env.DB.batch([
    env.DB.prepare("CREATE TABLE IF NOT EXISTS placa (la INTEGER, lo INTEGER, d INTEGER, dev TEXT, v INTEGER, sub INTEGER, pla REAL, plo REAL, t INTEGER, PRIMARY KEY (la, lo, d, dev))"),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS placa_ll ON placa(la, lo)")
  ]);
  pronto4 = true;
}
__name(tabelasPlacas, "tabelasPlacas");
async function postPlacas(req, env) {
  const txt = await req.text();
  if (txt.length > 5e4) return [{ erro: "demasiado grande" }, 413];
  let b;
  try {
    b = JSON.parse(txt);
  } catch (e) {
    return [{ erro: "JSON inv\xE1lido" }, 400];
  }
  const dev = typeof b.dev === "string" ? b.dev.slice(0, 64) : "";
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(dev)) return [{ erro: "dev inv\xE1lido" }, 400];
  await tabelasPlacas(env);
  const agora = Date.now(), st = [];
  for (const p of Array.isArray(b.p) ? b.p.slice(0, 100) : []) {
    if (!p || !okLL3(p.ll) || !VALIDOS.has(+p.v)) continue;
    const d = Math.floor(+p.d);
    if (!(d >= 0 && d <= 7)) continue;
    const t = Math.min(isFinite(p.t) ? Math.floor(p.t) : agora, agora);
    if (t < agora - ANO) continue;
    const lo = +p.ll[0], la = +p.ll[1];
    st.push(env.DB.prepare("INSERT INTO placa(la,lo,d,dev,v,sub,pla,plo,t) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9) ON CONFLICT(la,lo,d,dev) DO UPDATE SET v=excluded.v, sub=excluded.sub, pla=excluded.pla, plo=excluded.plo, t=excluded.t WHERE excluded.t >= placa.t").bind(Math.round(la / G), Math.round(lo / G), d, dev, +p.v, p.sub ? 1 : 0, +la.toFixed(6), +lo.toFixed(6), t));
  }
  if (st.length) await env.DB.batch(st);
  return [{ ok: true, gravadas: st.length }];
}
__name(postPlacas, "postPlacas");
async function getPlacas(url, env) {
  const b = (url.searchParams.get("bbox") || "").split(",").map(Number);
  if (b.length !== 4 || b.some((x) => !isFinite(x)) || b[2] < b[0] || b[3] < b[1] || b[2] - b[0] > 0.5 || b[3] - b[1] > 0.5) return [{ erro: "bbox=lon1,lat1,lon2,lat2 (m\xE1x. 0,5\xB0)" }, 400];
  await tabelasPlacas(env);
  const rs = (await env.DB.prepare("SELECT la, lo, d, v, COUNT(*) AS n, SUM(sub) AS sub, AVG(pla) AS pla, AVG(plo) AS plo FROM placa WHERE la BETWEEN ?1 AND ?2 AND lo BETWEEN ?3 AND ?4 AND t > ?5 GROUP BY la, lo, d, v").bind(Math.round(b[1] / G), Math.round(b[3] / G), Math.round(b[0] / G), Math.round(b[2] / G), Date.now() - ANO).all()).results || [];
  const cel2 = /* @__PURE__ */ new Map();
  for (const r of rs) {
    const k = r.la + ":" + r.lo + ":" + r.d;
    (cel2.get(k) || cel2.set(k, []).get(k)).push(r);
  }
  const p = [];
  for (const lista of cel2.values()) {
    const tot = lista.reduce((s4, r) => s4 + r.n, 0), top = lista.sort((a, c) => c.n - a.n)[0];
    if (top.n >= 2 && top.n * 3 >= tot * 2) p.push({ ll: [+top.plo.toFixed(6), +top.pla.toFixed(6)], d: top.d, v: top.v, n: top.n, sub: top.sub * 2 >= top.n ? 1 : 0 });
  }
  return [{ p: p.slice(0, 2e3) }];
}
__name(getPlacas, "getPlacas");
async function limparPlacas(env) {
  await tabelasPlacas(env);
  await env.DB.prepare("DELETE FROM placa WHERE t < ?1").bind(Date.now() - ANO).run();
}
__name(limparPlacas, "limparPlacas");

// bloqueios.js
var H6 = 6 * 36e5;
var MAXV = 48 * 36e5;
var PERTO = 2e-3;
var DIA3 = 864e5;
var okLL4 = /* @__PURE__ */ __name((ll) => Array.isArray(ll) && ll.length === 2 && isFinite(ll[0]) && isFinite(ll[1]) && Math.abs(ll[0]) <= 180 && Math.abs(ll[1]) <= 90, "okLL");
var r6 = /* @__PURE__ */ __name((x) => +(+x).toFixed(6), "r6");
var pronto5 = false;
async function tabelasBloq(env) {
  if (pronto5) return;
  await env.DB.batch([
    env.DB.prepare("CREATE TABLE IF NOT EXISTS bloq (id INTEGER PRIMARY KEY AUTOINCREMENT, dev TEXT, alo REAL, ala REAL, blo REAL, bla REAL, t INTEGER, ate INTEGER, sim INTEGER DEFAULT 1, nao INTEGER DEFAULT 0)"),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS bloq_ll ON bloq(ala, alo)"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS bloqv (id INTEGER, dev TEXT, v INTEGER, t INTEGER, PRIMARY KEY (id, dev))")
  ]);
  pronto5 = true;
}
__name(tabelasBloq, "tabelasBloq");
async function postBloq(req, env) {
  const txt = await req.text();
  if (txt.length > 5e3) return [{ erro: "demasiado grande" }, 413];
  let b;
  try {
    b = JSON.parse(txt);
  } catch (e) {
    return [{ erro: "JSON inv\xE1lido" }, 400];
  }
  const dev = typeof b.dev === "string" ? b.dev.slice(0, 64) : "";
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(dev)) return [{ erro: "dev inv\xE1lido" }, 400];
  if (!okLL4(b.a)) return [{ erro: "a inv\xE1lido" }, 400];
  const bb = okLL4(b.b) && Math.abs(b.b[0] - b.a[0]) < 0.3 && Math.abs(b.b[1] - b.a[1]) < 0.3 ? b.b : null;
  await tabelasBloq(env);
  const agora = Date.now(), [lo, la] = b.a.map(Number);
  const n = (await env.DB.prepare("SELECT COUNT(*) AS n FROM bloqv WHERE dev = ?1 AND t > ?2").bind(dev, agora - 36e5).first()).n;
  if (n >= 15) return [{ erro: "demasiados avisos, tente mais tarde" }, 429];
  const perto = await env.DB.prepare("SELECT * FROM bloq WHERE ate > ?1 AND ala BETWEEN ?2 AND ?3 AND alo BETWEEN ?4 AND ?5 ORDER BY ABS(ala - ?6) + ABS(alo - ?7) LIMIT 1").bind(agora, la - PERTO, la + PERTO, lo - PERTO * 1.5, lo + PERTO * 1.5, la, lo).first();
  if (b.fim) {
    if (!perto) return [{ ok: true, estado: "nada" }];
    const ant = await env.DB.prepare("SELECT v FROM bloqv WHERE id = ?1 AND dev = ?2").bind(perto.id, dev).first();
    const nao = perto.nao + (ant && ant.v === 0 ? 0 : 1), fecha = perto.dev === dev || nao >= 2;
    await env.DB.batch([
      env.DB.prepare("INSERT INTO bloqv(id,dev,v,t) VALUES(?1,?2,0,?3) ON CONFLICT(id,dev) DO UPDATE SET v=0, t=?3").bind(perto.id, dev, agora),
      env.DB.prepare("UPDATE bloq SET nao = ?2, ate = ?3 WHERE id = ?1").bind(perto.id, nao, fecha ? agora : perto.ate)
    ]);
    return [{ ok: true, id: perto.id, estado: fecha ? "aberta" : "aviso" }];
  }
  if (perto) {
    const ant = await env.DB.prepare("SELECT v FROM bloqv WHERE id = ?1 AND dev = ?2").bind(perto.id, dev).first();
    const novo = !ant || ant.v !== 1, ate = Math.min(perto.t + MAXV, agora + H6);
    const st = [
      env.DB.prepare("INSERT INTO bloqv(id,dev,v,t) VALUES(?1,?2,1,?3) ON CONFLICT(id,dev) DO UPDATE SET v=1, t=?3").bind(perto.id, dev, agora),
      env.DB.prepare("UPDATE bloq SET sim = sim + ?2, ate = MAX(ate, ?3)" + (bb && perto.blo == null ? ", blo = ?4, bla = ?5" : "") + " WHERE id = ?1").bind(...[perto.id, novo ? 1 : 0, ate].concat(bb && perto.blo == null ? [r6(bb[0]), r6(bb[1])] : []))
    ];
    await env.DB.batch(st);
    return [{ ok: true, id: perto.id, estado: "confirmado" }];
  }
  const r = await env.DB.prepare("INSERT INTO bloq(dev,alo,ala,blo,bla,t,ate) VALUES(?1,?2,?3,?4,?5,?6,?7) RETURNING id").bind(dev, r6(lo), r6(la), bb ? r6(bb[0]) : null, bb ? r6(bb[1]) : null, agora, agora + H6).first();
  await env.DB.prepare("INSERT INTO bloqv(id,dev,v,t) VALUES(?1,?2,1,?3)").bind(r.id, dev, agora).run();
  return [{ ok: true, id: r.id, estado: "novo" }];
}
__name(postBloq, "postBloq");
async function getBloq(url, env) {
  const b = (url.searchParams.get("bbox") || "").split(",").map(Number);
  if (b.length !== 4 || b.some((x) => !isFinite(x)) || b[2] < b[0] || b[3] < b[1] || b[2] - b[0] > 1 || b[3] - b[1] > 1) return [{ erro: "bbox=lon1,lat1,lon2,lat2 (m\xE1x. 1\xB0)" }, 400];
  await tabelasBloq(env);
  const rs = (await env.DB.prepare("SELECT id, alo, ala, blo, bla, t, ate, sim FROM bloq WHERE ate > ?1 AND ala BETWEEN ?2 AND ?3 AND alo BETWEEN ?4 AND ?5 LIMIT 500").bind(Date.now(), b[1], b[3], b[0], b[2]).all()).results || [];
  return [{ b: rs.map((r) => ({ id: r.id, a: [r.alo, r.ala], b: r.blo != null ? [r.blo, r.bla] : null, t: r.t, ate: r.ate, n: r.sim })) }];
}
__name(getBloq, "getBloq");
async function limparBloq(env) {
  await tabelasBloq(env);
  const lim = Date.now() - 7 * DIA3;
  await env.DB.batch([
    env.DB.prepare("DELETE FROM bloqv WHERE id IN (SELECT id FROM bloq WHERE ate < ?1)").bind(lim),
    env.DB.prepare("DELETE FROM bloq WHERE ate < ?1").bind(lim)
  ]);
}
__name(limparBloq, "limparBloq");

// opinioes.js
var okDev = /* @__PURE__ */ __name((d) => typeof d === "string" && /^[A-Za-z0-9_-]{6,64}$/.test(d), "okDev");
var LIMPA = /* @__PURE__ */ __name((s4) => String(s4 || "").replace(/[\u0000-\u001f\u007f]/g, " ").trim(), "LIMPA");
var pronto6 = false;
async function tabelasOpinioes(env) {
  if (pronto6) return;
  await env.DB.batch([
    env.DB.prepare("CREATE TABLE IF NOT EXISTS opin (id INTEGER PRIMARY KEY AUTOINCREMENT, poi TEXT, la REAL, lo REAL, dev TEXT, txt TEXT, foto TEXT, t INTEGER, den INTEGER DEFAULT 0)"),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS opin_poi ON opin(poi, t)"),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS opin_dev ON opin(dev, t)"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS opin_den (id INTEGER, dev TEXT, PRIMARY KEY (id, dev))")
  ]);
  pronto6 = true;
}
__name(tabelasOpinioes, "tabelasOpinioes");
async function corpo(req, max) {
  const t = await req.text();
  if (t.length > max) return [null, [{ erro: "demasiado grande" }, 413]];
  try {
    return [JSON.parse(t)];
  } catch (e) {
    return [null, [{ erro: "JSON inv\xE1lido" }, 400]];
  }
}
__name(corpo, "corpo");
async function tratarOpinioes(path, req, url, env) {
  await tabelasOpinioes(env);
  if (path === "/v1/opinioes" && req.method === "GET") {
    const poi = LIMPA(url.searchParams.get("poi")).slice(0, 120);
    if (!poi) return [{ erro: "falta poi" }, 400];
    const rs = (await env.DB.prepare("SELECT id, txt, foto IS NOT NULL AND foto<>'' AS f, t FROM opin WHERE poi=?1 AND den<2 ORDER BY t DESC LIMIT 30").bind(poi).all()).results || [];
    return [{ l: rs.map((r) => ({ id: r.id, txt: r.txt || "", foto: !!r.f, t: r.t })) }, 200, { "Cache-Control": "public, max-age=60" }];
  }
  if (path === "/v1/opinioes/foto" && req.method === "GET") {
    const id2 = +url.searchParams.get("id");
    if (!(id2 > 0)) return [{ erro: "id" }, 400];
    const r = await env.DB.prepare("SELECT foto FROM opin WHERE id=?1 AND den<2").bind(id2).first();
    if (!r || !r.foto) return [{ erro: "n\xE3o encontrado" }, 404];
    const b64 = r.foto.replace(/^data:image\/jpeg;base64,/, ""), bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    return ["RAW", 200, { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=86400" }, bin];
  }
  if (req.method !== "POST") return [{ erro: "m\xE9todo n\xE3o suportado" }, 405];
  const [b, err] = await corpo(req, 4e5);
  if (err) return err;
  if (!b || !okDev(b.dev)) return [{ erro: "dev inv\xE1lido" }, 400];
  if (path === "/v1/opinioes") {
    const poi = LIMPA(b.poi).slice(0, 120), txt = LIMPA(b.txt).slice(0, 280), foto = typeof b.foto === "string" ? b.foto : "";
    const ll = Array.isArray(b.ll) ? b.ll.map(Number) : [];
    if (!poi || !(txt || foto)) return [{ erro: "falta texto ou foto" }, 400];
    if (foto && (!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(foto) || foto.length > 34e4)) return [{ erro: "foto inv\xE1lida (JPEG at\xE9 250 KB)" }, 400];
    const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM opin WHERE dev=?1 AND t>?2").bind(b.dev, Date.now() - 864e5).first();
    if (n && n.n >= 15) return [{ erro: "limite di\xE1rio" }, 429];
    const r = await env.DB.prepare("INSERT INTO opin(poi, la, lo, dev, txt, foto, t) VALUES(?1,?2,?3,?4,?5,?6,?7)").bind(poi, isFinite(ll[1]) ? +ll[1] : null, isFinite(ll[0]) ? +ll[0] : null, b.dev, txt, foto || null, Date.now()).run();
    return [{ ok: true, id: r.meta && r.meta.last_row_id }];
  }
  const id = +b.id;
  if (!(id > 0)) return [{ erro: "id" }, 400];
  if (path === "/v1/opinioes/denuncia") {
    await env.DB.prepare("INSERT OR IGNORE INTO opin_den(id, dev) VALUES(?1, ?2)").bind(id, b.dev).run();
    await env.DB.prepare("UPDATE opin SET den=(SELECT COUNT(*) FROM opin_den WHERE opin_den.id=?1) WHERE id=?1").bind(id).run();
    return [{ ok: true }];
  }
  if (path === "/v1/opinioes/apagar") {
    await env.DB.prepare("DELETE FROM opin WHERE id=?1 AND dev=?2").bind(id, b.dev).run();
    return [{ ok: true }];
  }
  return [{ erro: "n\xE3o encontrado" }, 404];
}
__name(tratarOpinioes, "tratarOpinioes");
async function limparOpinioes(env) {
  await tabelasOpinioes(env);
  await env.DB.batch([env.DB.prepare("DELETE FROM opin WHERE t < ?1").bind(Date.now() - 730 * 864e5), env.DB.prepare("DELETE FROM opin_den WHERE id NOT IN (SELECT id FROM opin)")]);
}
__name(limparOpinioes, "limparOpinioes");

// fronteiras.js
var G2 = 0.01;
var okLL5 = /* @__PURE__ */ __name((ll) => Array.isArray(ll) && ll.length === 2 && isFinite(ll[0]) && isFinite(ll[1]) && Math.abs(ll[0]) <= 180 && Math.abs(ll[1]) <= 90, "okLL");
var cc = /* @__PURE__ */ __name((s4) => typeof s4 === "string" && /^[a-z]{2}$/.test(s4) ? s4 : "", "cc");
var pronto7 = false;
async function tabelasFronteiras(env) {
  if (pronto7) return;
  await env.DB.batch([
    env.DB.prepare("CREATE TABLE IF NOT EXISTS fila (gla INTEGER, glo INTEGER, dev TEXT, de TEXT, para TEXT, min INTEGER, t INTEGER, wd INTEGER, h INTEGER, PRIMARY KEY (gla, glo, dev, t))"),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS fila_g ON fila(gla, glo, t)")
  ]);
  pronto7 = true;
}
__name(tabelasFronteiras, "tabelasFronteiras");
async function postFronteiras(req, env) {
  const txt = await req.text();
  if (txt.length > 2e4) return [{ erro: "demasiado grande" }, 413];
  let b;
  try {
    b = JSON.parse(txt);
  } catch (e) {
    return [{ erro: "JSON inv\xE1lido" }, 400];
  }
  if (typeof b.dev !== "string" || !/^[A-Za-z0-9_-]{6,64}$/.test(b.dev)) return [{ erro: "dev inv\xE1lido" }, 400];
  await tabelasFronteiras(env);
  const agora = Date.now(), st = [];
  for (const f of Array.isArray(b.f) ? b.f.slice(0, 20) : []) {
    if (!f || !okLL5(f.ll) || !(f.min >= 0 && f.min <= 1440)) continue;
    const t = Math.min(isFinite(f.t) ? Math.floor(f.t) : agora, agora);
    if (t < agora - 864e5) continue;
    const d = new Date(t);
    st.push(env.DB.prepare("INSERT OR IGNORE INTO fila(gla,glo,dev,de,para,min,t,wd,h) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9)").bind(Math.round(f.ll[1] / G2), Math.round(f.ll[0] / G2), b.dev, cc(f.de), cc(f.para), Math.round(f.min), t, d.getUTCDay(), d.getUTCHours()));
  }
  if (st.length) await env.DB.batch(st);
  return [{ ok: true, gravados: st.length }];
}
__name(postFronteiras, "postFronteiras");
var med = /* @__PURE__ */ __name((a) => {
  a = a.slice().sort((x, y) => x - y);
  return a.length ? a[Math.floor(a.length / 2)] : null;
}, "med");
async function getFronteiras(url, env) {
  const v = (url.searchParams.get("ll") || "").split(",").map(Number);
  if (!okLL5(v)) return [{ erro: "ll=lon,lat" }, 400];
  await tabelasFronteiras(env);
  const la = Math.round(v[1] / G2), lo = Math.round(v[0] / G2), agora = Date.now();
  const rs = (await env.DB.prepare("SELECT min, t, wd, h FROM fila WHERE gla BETWEEN ?1 AND ?2 AND glo BETWEEN ?3 AND ?4 AND t > ?5").bind(la - 3, la + 3, lo - 3, lo + 3, agora - 90 * 864e5).all()).results || [];
  const rec = rs.filter((r) => r.t > agora - 3 * 36e5);
  const horas = {};
  const by = {};
  rs.forEach((r) => {
    (by[r.wd + "-" + r.h] = by[r.wd + "-" + r.h] || []).push(r.min);
  });
  Object.keys(by).forEach((k) => {
    if (by[k].length >= 2) horas[k] = { min: med(by[k]), n: by[k].length };
  });
  return [{ agora: rec.length ? { min: med(rec.map((r) => r.min)), n: rec.length, t: Math.max(...rec.map((r) => r.t)) } : null, horas }];
}
__name(getFronteiras, "getFronteiras");
async function limparFronteiras(env) {
  await tabelasFronteiras(env);
  await env.DB.prepare("DELETE FROM fila WHERE t < ?1").bind(Date.now() - 120 * 864e5).run();
}
__name(limparFronteiras, "limparFronteiras");

// sinais.js
var PONTO = ["sos", "ani", "len"];
var PERTO2 = 3e-3;
var okLL6 = /* @__PURE__ */ __name((ll) => Array.isArray(ll) && ll.length === 2 && ll.every((x) => typeof x === "number" && isFinite(x)) && Math.abs(ll[0]) <= 180 && Math.abs(ll[1]) <= 90, "okLL");
var r62 = /* @__PURE__ */ __name((x) => +(+x).toFixed(6), "r6");
var dif = /* @__PURE__ */ __name((a, b) => Math.abs((a - b + 540) % 360 - 180), "dif");
var HORA = /^((Mo|Tu|We|Th|Fr|Sa|Su)(-(Mo|Tu|We|Th|Fr|Sa|Su))? )?([01]\d|2[0-3]):[0-5]\d-([01]\d|2[0-4]):[0-5]\d$/;
var pronto8 = false;
async function tabelasSinais(env) {
  if (pronto8) return;
  await env.DB.batch([
    env.DB.prepare("CREATE TABLE IF NOT EXISTS sinal (id INTEGER PRIMARY KEY AUTOINCREMENT, dev TEXT, k TEXT, v INTEGER, h TEXT, alo REAL, ala REAL, blo REAL, bla REAL, hdg INTEGER, t INTEGER, sim INTEGER DEFAULT 1, nao INTEGER DEFAULT 0, fim INTEGER DEFAULT 0)"),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS sinal_ll ON sinal(ala, alo)"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS sinalv (id INTEGER, dev TEXT, v INTEGER, t INTEGER, PRIMARY KEY (id, dev))")
  ]);
  pronto8 = true;
}
__name(tabelasSinais, "tabelasSinais");
async function postSinais(req, env) {
  const txt = await req.text();
  if (txt.length > 5e3) return [{ erro: "demasiado grande" }, 413];
  let b;
  try {
    b = JSON.parse(txt);
  } catch (e) {
    return [{ erro: "JSON inv\xE1lido" }, 400];
  }
  const dev = b && typeof b.dev === "string" ? b.dev : "";
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(dev)) return [{ erro: "dev inv\xE1lido" }, 400];
  await tabelasSinais(env);
  const agora = Date.now();
  const n = (await env.DB.prepare("SELECT COUNT(*) AS n FROM sinalv WHERE dev = ?1 AND t > ?2").bind(dev, agora - 36e5).first()).n;
  if (n >= 30) return [{ erro: "demasiadas placas, tente mais tarde" }, 429];
  const votar = /* @__PURE__ */ __name((id, v2) => env.DB.prepare("INSERT INTO sinalv(id,dev,v,t) VALUES(?1,?2,?3,?4) ON CONFLICT(id,dev) DO UPDATE SET v=?3, t=?4").bind(id, dev, v2, agora), "votar");
  const contar = /* @__PURE__ */ __name((id) => env.DB.prepare("UPDATE sinal SET sim = (SELECT COUNT(*) FROM sinalv WHERE id = ?1 AND v = 1), nao = (SELECT COUNT(*) FROM sinalv WHERE id = ?1 AND v = 0) WHERE id = ?1").bind(id), "contar");
  if (b.nao) {
    const s5 = await env.DB.prepare("SELECT * FROM sinal WHERE id = ?1 AND fim = 0").bind(Math.floor(+b.id) || 0).first();
    if (!s5) return [{ ok: true, estado: "nada" }];
    await env.DB.batch([votar(s5.id, 0), contar(s5.id)]);
    const c = await env.DB.prepare("SELECT sim, nao FROM sinal WHERE id = ?1").bind(s5.id).first();
    const fecha = s5.dev === dev || c.nao >= 2 && c.nao > c.sim;
    if (fecha) await env.DB.prepare("UPDATE sinal SET fim = ?2 WHERE id = ?1").bind(s5.id, agora).run();
    return [{ ok: true, id: s5.id, estado: fecha ? "retirada" : "aviso" }];
  }
  const k = ["ovt", "lim", "sos", "ani", "len"].includes(b.k) ? b.k : "";
  if (!k) return [{ erro: "k inv\xE1lido" }, 400];
  const v = k === "lim" ? +b.v : null;
  if (k === "lim" && !(v >= 30 && v <= 100 && v % 5 === 0)) return [{ erro: "v inv\xE1lido" }, 400];
  const h = b.h && !PONTO.includes(k) ? String(b.h) : "";
  if (h && !HORA.test(h)) return [{ erro: "h inv\xE1lido" }, 400];
  if (!okLL6(b.a)) return [{ erro: "a inv\xE1lido" }, 400];
  const bb = !PONTO.includes(k) && okLL6(b.b) && Math.abs(b.b[0] - b.a[0]) < 0.5 && Math.abs(b.b[1] - b.a[1]) < 0.5 ? b.b : null;
  const hdg = typeof b.hdg === "number" && b.hdg >= 0 && b.hdg <= 360 ? Math.round(b.hdg) % 360 : null, [lo, la] = b.a;
  const cand = (await env.DB.prepare("SELECT * FROM sinal WHERE fim = 0 AND k = ?1 AND ala BETWEEN ?2 AND ?3 AND alo BETWEEN ?4 AND ?5 LIMIT 20").bind(k, la - PERTO2, la + PERTO2, lo - PERTO2 * 1.5, lo + PERTO2 * 1.5).all()).results || [];
  const s4 = cand.find((x) => (x.hdg == null || hdg == null || dif(x.hdg, hdg) < 45) && (k !== "lim" || x.v === v));
  if (s4) {
    const st = [votar(s4.id, 1), contar(s4.id)];
    if (bb && (s4.blo == null || s4.dev === dev)) st.push(env.DB.prepare("UPDATE sinal SET blo = ?2, bla = ?3 WHERE id = ?1").bind(s4.id, r62(bb[0]), r62(bb[1])));
    if (s4.dev === dev) st.push(env.DB.prepare("UPDATE sinal SET h = ?2 WHERE id = ?1").bind(s4.id, h));
    await env.DB.batch(st);
    return [{ ok: true, id: s4.id, estado: "confirmado" }];
  }
  const r = await env.DB.prepare("INSERT INTO sinal(dev,k,v,h,alo,ala,blo,bla,hdg,t) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10) RETURNING id").bind(dev, k, v, h, r62(lo), r62(la), bb ? r62(bb[0]) : null, bb ? r62(bb[1]) : null, hdg, agora).first();
  await votar(r.id, 1).run();
  return [{ ok: true, id: r.id, estado: "novo" }];
}
__name(postSinais, "postSinais");
async function getSinais(url, env) {
  const b = (url.searchParams.get("bbox") || "").split(",").map(Number);
  if (b.length !== 4 || b.some((x) => !isFinite(x)) || b[2] < b[0] || b[3] < b[1] || b[2] - b[0] > 1 || b[3] - b[1] > 1) return [{ erro: "bbox=lon1,lat1,lon2,lat2 (m\xE1x. 1\xB0)" }, 400];
  await tabelasSinais(env);
  const rs = (await env.DB.prepare("SELECT id, k, v, h, alo, ala, blo, bla, hdg, sim FROM sinal WHERE fim = 0 AND ala BETWEEN ?1 AND ?2 AND alo BETWEEN ?3 AND ?4 LIMIT 1000").bind(b[1], b[3], b[0], b[2]).all()).results || [];
  return [{ s: rs.map((r) => ({ id: r.id, k: r.k, v: r.v, h: r.h || "", a: [r.alo, r.ala], b: r.blo != null ? [r.blo, r.bla] : null, hdg: r.hdg, n: r.sim })) }];
}
__name(getSinais, "getSinais");
async function limparSinais(env) {
  await tabelasSinais(env);
  const lim = Date.now() - 90 * 864e5;
  await env.DB.batch([
    env.DB.prepare("DELETE FROM sinalv WHERE id IN (SELECT id FROM sinal WHERE fim > 0 AND fim < ?1)").bind(lim),
    env.DB.prepare("DELETE FROM sinal WHERE fim > 0 AND fim < ?1").bind(lim)
  ]);
}
__name(limparSinais, "limparSinais");

// alertas.js
var H = 36e5;
var VIDA = { objeto: 2 * H, "carro-parado": H, acidente: 2 * H, animal: H };
var MAXV2 = 6 * H;
var PERTO3 = 2e-3;
var okLL7 = /* @__PURE__ */ __name((ll) => Array.isArray(ll) && ll.length === 2 && ll.every((x) => typeof x === "number" && isFinite(x)) && Math.abs(ll[0]) <= 180 && Math.abs(ll[1]) <= 90, "okLL");
var r63 = /* @__PURE__ */ __name((x) => +(+x).toFixed(6), "r6");
var dif2 = /* @__PURE__ */ __name((a, b) => Math.abs((a - b + 540) % 360 - 180), "dif");
var pronto9 = false;
async function tabelasAlertas(env) {
  if (pronto9) return;
  await env.DB.batch([
    env.DB.prepare("CREATE TABLE IF NOT EXISTS alerta (id INTEGER PRIMARY KEY AUTOINCREMENT, dev TEXT, k TEXT, lo REAL, la REAL, hdg INTEGER, t INTEGER, ate INTEGER, sim INTEGER DEFAULT 1, nao INTEGER DEFAULT 0)"),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS alerta_ll ON alerta(la, lo)"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS alertav (id INTEGER, dev TEXT, v INTEGER, t INTEGER, PRIMARY KEY (id, dev))")
  ]);
  pronto9 = true;
}
__name(tabelasAlertas, "tabelasAlertas");
async function postAlertas(req, env) {
  const txt = await req.text();
  if (txt.length > 2e3) return [{ erro: "demasiado grande" }, 413];
  let b;
  try {
    b = JSON.parse(txt);
  } catch (e) {
    return [{ erro: "JSON inv\xE1lido" }, 400];
  }
  const dev = b && typeof b.dev === "string" ? b.dev : "";
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(dev)) return [{ erro: "dev inv\xE1lido" }, 400];
  await tabelasAlertas(env);
  const agora = Date.now();
  const n = (await env.DB.prepare("SELECT COUNT(*) AS n FROM alertav WHERE dev = ?1 AND t > ?2").bind(dev, agora - H).first()).n;
  if (n >= 30) return [{ erro: "demasiados avisos, tente mais tarde" }, 429];
  const votar = /* @__PURE__ */ __name((id, v) => env.DB.prepare("INSERT INTO alertav(id,dev,v,t) VALUES(?1,?2,?3,?4) ON CONFLICT(id,dev) DO UPDATE SET v=?3, t=?4").bind(id, dev, v, agora), "votar");
  const contar = /* @__PURE__ */ __name((id) => env.DB.prepare("UPDATE alerta SET sim = (SELECT COUNT(*) FROM alertav WHERE id = ?1 AND v = 1), nao = (SELECT COUNT(*) FROM alertav WHERE id = ?1 AND v = 0) WHERE id = ?1").bind(id), "contar");
  const confirma = /* @__PURE__ */ __name(async (s5) => {
    const ate = Math.max(s5.ate, Math.min(s5.t + MAXV2, agora + VIDA[s5.k]));
    await env.DB.batch([votar(s5.id, 1), contar(s5.id), env.DB.prepare("UPDATE alerta SET ate = ?2 WHERE id = ?1").bind(s5.id, ate)]);
    return [{ ok: true, id: s5.id, estado: "confirmado", ate }];
  }, "confirma");
  if (b.id != null) {
    const s5 = await env.DB.prepare("SELECT * FROM alerta WHERE id = ?1 AND ate > ?2").bind(Math.floor(+b.id) || 0, agora).first();
    if (!s5) return [{ ok: true, estado: "nada" }];
    if (!b.nao) return confirma(s5);
    await env.DB.batch([votar(s5.id, 0), contar(s5.id)]);
    const nao = (await env.DB.prepare("SELECT nao FROM alerta WHERE id = ?1").bind(s5.id).first()).nao, fecha = s5.dev === dev || nao >= 2;
    if (fecha) await env.DB.prepare("UPDATE alerta SET ate = ?2 WHERE id = ?1").bind(s5.id, agora).run();
    return [{ ok: true, id: s5.id, estado: fecha ? "retirado" : "aviso" }];
  }
  const k = Object.prototype.hasOwnProperty.call(VIDA, b.k) ? b.k : "";
  if (!k) return [{ erro: "k inv\xE1lido" }, 400];
  if (!okLL7(b.a)) return [{ erro: "a inv\xE1lido" }, 400];
  const t = agora - Math.max(0, +b.h || 0);
  if (t + VIDA[k] <= agora) return [{ ok: true, estado: "expirado" }];
  const hdg = typeof b.hdg === "number" && b.hdg >= 0 && b.hdg <= 360 ? Math.round(b.hdg) % 360 : null, [lo, la] = b.a;
  const cand = (await env.DB.prepare("SELECT * FROM alerta WHERE ate > ?1 AND k = ?2 AND la BETWEEN ?3 AND ?4 AND lo BETWEEN ?5 AND ?6 LIMIT 20").bind(agora, k, la - PERTO3, la + PERTO3, lo - PERTO3 * 1.5, lo + PERTO3 * 1.5).all()).results || [];
  const s4 = cand.find((x) => x.hdg == null || hdg == null || dif2(x.hdg, hdg) < 60);
  if (s4) return confirma(s4);
  const r = await env.DB.prepare("INSERT INTO alerta(dev,k,lo,la,hdg,t,ate) VALUES(?1,?2,?3,?4,?5,?6,?7) RETURNING id").bind(dev, k, r63(lo), r63(la), hdg, t, t + VIDA[k]).first();
  await votar(r.id, 1).run();
  return [{ ok: true, id: r.id, estado: "novo", ate: t + VIDA[k] }];
}
__name(postAlertas, "postAlertas");
async function getAlertas(url, env) {
  const b = (url.searchParams.get("bbox") || "").split(",").map(Number);
  if (b.length !== 4 || b.some((x) => !isFinite(x)) || b[2] < b[0] || b[3] < b[1] || b[2] - b[0] > 1 || b[3] - b[1] > 1) return [{ erro: "bbox=lon1,lat1,lon2,lat2 (m\xE1x. 1\xB0)" }, 400];
  await tabelasAlertas(env);
  const rs = (await env.DB.prepare("SELECT id, k, lo, la, hdg, t, ate, sim FROM alerta WHERE ate > ?1 AND la BETWEEN ?2 AND ?3 AND lo BETWEEN ?4 AND ?5 ORDER BY t DESC LIMIT 500").bind(Date.now(), b[1], b[3], b[0], b[2]).all()).results || [];
  return [{ a: rs.map((r) => ({ id: r.id, k: r.k, a: [r.lo, r.la], hdg: r.hdg, t: r.t, ate: r.ate, n: r.sim })) }];
}
__name(getAlertas, "getAlertas");
async function limparAlertas(env) {
  await tabelasAlertas(env);
  const lim = Date.now() - 48 * H;
  await env.DB.batch([
    env.DB.prepare("DELETE FROM alertav WHERE id IN (SELECT id FROM alerta WHERE ate < ?1)").bind(lim),
    env.DB.prepare("DELETE FROM alerta WHERE ate < ?1").bind(lim)
  ]);
}
__name(limparAlertas, "limparAlertas");

// chamadas.js
import { DurableObject } from "cloudflare:workers";
var STUN = [{ urls: ["stun:stun.cloudflare.com:3478", "stun:stun.l.google.com:19302"] }];
var MAX_MSG = 4e4;
var LIGAR_10MIN = 20;
var GELO_DIA = 30;
var GELO_MES = 900;
var PASSA = /* @__PURE__ */ new Set(["atende", "sdp", "ice", "estado"]);
var idOk = /* @__PURE__ */ __name((x) => typeof x === "string" && /^[A-Za-z0-9_-]{8,40}$/.test(x), "idOk");
function abrirChamadas(req, url, env) {
  const d = url.searchParams.get("d") || "";
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(d)) return new Response("d", { status: 400 });
  if (req.headers.get("Upgrade") !== "websocket") return new Response("websocket", { status: 426 });
  return env.TOQUE.get(env.TOQUE.idFromName(d)).fetch(req);
}
__name(abrirChamadas, "abrirChamadas");
async function passagem(env, dev) {
  if (!env.TURN_KEY_ID || !env.TURN_KEY_API_TOKEN) return null;
  const hoje = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS gelo (dia TEXT NOT NULL, dev TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (dia, dev))").run();
  const n = await env.DB.prepare("SELECT (SELECT n FROM gelo WHERE dia=?1 AND dev=?2) AS eu, (SELECT SUM(n) FROM gelo WHERE dia>=?3) AS mes").bind(hoje, dev, hoje.slice(0, 8) + "01").first();
  if ((n.eu || 0) >= GELO_DIA || (n.mes || 0) >= GELO_MES) return null;
  await env.DB.prepare("INSERT INTO gelo(dia,dev,n) VALUES(?1,?2,1) ON CONFLICT(dia,dev) DO UPDATE SET n=n+1").bind(hoje, dev).run();
  const r = await fetch("https://rtc.live.cloudflare.com/v1/turn/keys/" + env.TURN_KEY_ID + "/credentials/generate-ice-servers", {
    method: "POST",
    headers: { Authorization: "Bearer " + env.TURN_KEY_API_TOKEN, "Content-Type": "application/json" },
    body: JSON.stringify({ ttl: 3600 })
  });
  if (!r.ok) return null;
  const j = await r.json().catch(() => null);
  return j && Array.isArray(j.iceServers) ? j.iceServers : null;
}
__name(passagem, "passagem");
async function limparChamadas(env) {
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS gelo (dia TEXT NOT NULL, dev TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (dia, dev))").run();
  await env.DB.prepare("DELETE FROM gelo WHERE dia < ?1").bind(new Date(Date.now() - 40 * 864e5).toISOString().slice(0, 10)).run();
}
__name(limparChamadas, "limparChamadas");
var Toque = class extends DurableObject {
  static {
    __name(this, "Toque");
  }
  constructor(ctx, env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }
  async fetch(req) {
    const d = new URL(req.url).searchParams.get("d");
    const soltos = this.ctx.getWebSockets().filter((w) => !(w.deserializeAttachment() || {}).ok);
    while (soltos.length >= 4) this.fecha(soltos.shift(), 4001);
    const [cliente, meu] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(meu);
    meu.serializeAttachment({ d, ok: false });
    return new Response(null, { status: 101, webSocket: cliente });
  }
  fecha(ws, c) {
    try {
      ws.close(c, "");
    } catch (e) {
    }
  }
  manda(ws, o) {
    try {
      ws.send(JSON.stringify(o));
      return 1;
    } catch (e) {
      return 0;
    }
  }
  dentro() {
    return this.ctx.getWebSockets().filter((w) => w.readyState === 1 && (w.deserializeAttachment() || {}).ok);
  }
  /* chamado pelo objeto do outro telemóvel; com quem = chamada nova. Devolve quantas ligações receberam */
  entregar(m, com) {
    let n = 0;
    for (const ws of this.dentro()) {
      const a = ws.deserializeAttachment();
      if (com) {
        a.c = [...(a.c || []).filter((x) => x.id !== com.id), com].slice(-4);
        ws.serializeAttachment(a);
      } else if (!(a.c || []).some((x) => x.id === m.id)) continue;
      else if (m.t === "fim") {
        a.c = a.c.filter((x) => x.id !== m.id);
        ws.serializeAttachment(a);
      }
      n += this.manda(ws, m);
    }
    return n;
  }
  outro(dev) {
    return this.env.TOQUE.get(this.env.TOQUE.idFromName(dev));
  }
  perdida(de, para, video) {
    return this.env.DB.prepare("INSERT INTO msg(de,para,t,at) VALUES(?1,?2,?3,?4)").bind(de, para, video ? "\u{1F4DE} Chamada de v\xEDdeo perdida" : "\u{1F4DE} Chamada perdida", Date.now()).run();
  }
  async webSocketMessage(ws, txt) {
    const a = ws.deserializeAttachment() || {};
    if (typeof txt !== "string" || txt.length > MAX_MSG) return this.fecha(ws, 1009);
    let m;
    try {
      m = JSON.parse(txt);
    } catch (e) {
      return;
    }
    if (!m || typeof m !== "object") return;
    if (!a.ok) {
      if (m.t !== "entrar") return this.fecha(ws, 4001);
      await tabelasAmigos(this.env);
      const u = await quem(this.env, { dev: a.d, chave: m.chave }, false);
      if (!u || !u.nick) return this.fecha(ws, 4001);
      const velhos = this.dentro(), g = await this.ctx.storage.get("c"), c2 = (g && Date.now() - g.t < 12e4 ? g.c : []).concat(velhos.flatMap((w) => w.deserializeAttachment().c || [])).slice(-4);
      if (g) await this.ctx.storage.delete("c");
      velhos.forEach((w) => this.fecha(w, 4e3));
      ws.serializeAttachment({ d: a.d, ok: true, c: c2 });
      this.manda(ws, { t: "pronto" });
      return;
    }
    if (!idOk(m.id)) return;
    if (m.t === "ligar") return this.ligar(ws, a, m);
    const c = (a.c || []).find((x) => x.id === m.id);
    if (!c) return;
    if (PASSA.has(m.t)) {
      const n = await this.outro(c.dev).entregar(m);
      if (!n && m.t === "atende") this.manda(ws, { t: "fim", id: m.id, motivo: "caiu" });
    } else if (m.t === "gelo") {
      const g = await passagem(this.env, a.d).catch(() => null), o = { t: "gelo", id: m.id, gelo: g || STUN, passagem: !!g };
      await this.outro(c.dev).entregar(o);
      this.manda(ws, o);
    } else if (m.t === "fim") {
      const b = ws.deserializeAttachment();
      b.c = (b.c || []).filter((x) => x.id !== m.id);
      ws.serializeAttachment(b);
      const motivo = ["recusada", "ocupado", "perdida", "caiu"].includes(m.motivo) ? m.motivo : "fim";
      const n = await this.outro(c.dev).entregar({ t: "fim", id: m.id, motivo });
      if (!n && motivo === "perdida" && c.eu && !c.avisado) await this.perdida(a.d, c.dev, c.video);
    }
  }
  async ligar(ws, a, m) {
    const agora = Date.now(), l = (a.l || []).filter((t) => agora - t < 6e5);
    const nao = /* @__PURE__ */ __name((motivo) => this.manda(ws, { t: "fim", id: m.id, motivo }), "nao");
    const muda = /* @__PURE__ */ __name((f) => {
      const b = ws.deserializeAttachment();
      f(b);
      ws.serializeAttachment(b);
    }, "muda");
    if (l.length >= LIGAR_10MIN) return nao("muitas");
    muda((b) => {
      b.l = [...l, agora];
    });
    const p = await this.env.DB.prepare("SELECT o.dev, e.nick AS n, e.nome, e.cor FROM us o JOIN am ON am.a=?1 AND am.b=o.dev AND am.estado='amigos' JOIN us e ON e.dev=?1 WHERE o.nick=?2").bind(a.d, normNick(m.para)).first();
    if (!p) return nao("amigo");
    const video = !!m.video;
    muda((b) => {
      b.c = [...(b.c || []).filter((y) => y.id !== m.id), { id: m.id, dev: p.dev, video, eu: 1 }].slice(-4);
    });
    const n = await this.outro(p.dev).entregar({ t: "toca", id: m.id, de: p.n, nome: p.nome, cor: p.cor, video, gelo: STUN }, { id: m.id, dev: a.d, video });
    if (!n) {
      muda((b) => {
        b.c = (b.c || []).map((y) => y.id === m.id ? { ...y, avisado: 1 } : y);
      });
      await this.perdida(a.d, p.dev, video);
    }
    this.manda(ws, { t: "chama", id: m.id, online: n > 0, gelo: STUN });
  }
  async guarda(ws) {
    const a = ws.deserializeAttachment() || {};
    if (a.ok && (a.c || []).length && !this.dentro().some((w) => w !== ws)) await this.ctx.storage.put("c", { t: Date.now(), c: a.c });
  }
  // caiu a meio de uma chamada
  async webSocketClose(ws) {
    await this.guarda(ws);
    this.fecha(ws, 1e3);
  }
  async webSocketError(ws) {
    await this.guarda(ws);
    this.fecha(ws, 1011);
  }
};

// copia.js
var MAX_DADOS = 7e5;
var DIA4 = 864e5;
var s3 = /* @__PURE__ */ __name((x, n) => typeof x === "string" ? x.slice(0, n) : "", "s");
async function sha3(t) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t));
  return [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, "0")).join("");
}
__name(sha3, "sha");
var pronto10 = false;
async function tabelas(env) {
  if (pronto10) return;
  await env.DB.batch([
    env.DB.prepare("CREATE TABLE IF NOT EXISTS copia (id TEXT PRIMARY KEY, hash TEXT NOT NULL, v INTEGER NOT NULL, t INTEGER NOT NULL, sz INTEGER, dados TEXT, erros INTEGER DEFAULT 0, bloq INTEGER DEFAULT 0)")
  ]);
  pronto10 = true;
}
__name(tabelas, "tabelas");
var rotaCopia = /* @__PURE__ */ __name((p) => p === "/v1/copia/guardar" || p === "/v1/copia/ler" || p === "/v1/copia/apagar", "rotaCopia");
async function tratarCopia(req, env, path, json2) {
  if (req.method !== "POST") return json2({ erro: "use POST" }, 405);
  const len = +(req.headers.get("Content-Length") || 0);
  if (len > MAX_DADOS + 2e3) return json2({ erro: "demasiado grande" }, 413);
  let b;
  try {
    const txt = await req.text();
    if (txt.length > MAX_DADOS + 2e3) return json2({ erro: "demasiado grande" }, 413);
    b = JSON.parse(txt);
  } catch (e) {
    return json2({ erro: "JSON inv\xE1lido" }, 400);
  }
  const id = s3(b && b.id, 40), auth = s3(b && b.auth, 80);
  if (!/^[0-9a-f]{32}$/.test(id) || !/^[0-9a-f]{64}$/.test(auth)) return json2({ erro: "c\xF3digo inv\xE1lido" }, 400);
  await tabelas(env);
  const agora = Date.now(), h = await sha3("copia:" + auth);
  const c = await env.DB.prepare("SELECT id, hash, v, t, erros, bloq FROM copia WHERE id=?1").bind(id).first();
  if (c) {
    if (c.bloq > agora) return json2({ erro: "tente mais tarde" }, 429);
    if (c.hash !== h) {
      const e = (c.erros || 0) + 1;
      await env.DB.prepare("UPDATE copia SET erros=?2, bloq=?3 WHERE id=?1").bind(id, e >= 10 ? 0 : e, e >= 10 ? agora + 15 * 6e4 : 0).run();
      return json2({ erro: "c\xF3digo errado" }, 403);
    }
    if (c.erros) await env.DB.prepare("UPDATE copia SET erros=0 WHERE id=?1").bind(id).run();
  }
  if (path === "/v1/copia/ler") {
    if (!c) return json2({ vazio: true });
    if (Number.isInteger(b.desde) && b.desde === c.v) return json2({ v: c.v, igual: true });
    const r2 = await env.DB.prepare("SELECT v, t, dados FROM copia WHERE id=?1").bind(id).first();
    return json2({ v: r2.v, t: r2.t, dados: r2.dados || "" });
  }
  if (path === "/v1/copia/apagar") {
    if (c) await env.DB.prepare("DELETE FROM copia WHERE id=?1").bind(id).run();
    return json2({ ok: true });
  }
  const dados = s3(b.dados, MAX_DADOS + 1);
  if (!dados || dados.length > MAX_DADOS || !/^[A-Za-z0-9+/=]+$/.test(dados)) return json2({ erro: dados.length > MAX_DADOS ? "demasiado grande" : "dados inv\xE1lidos" }, dados.length > MAX_DADOS ? 413 : 400);
  const base = Number.isInteger(b.base) ? b.base : 0;
  if (!c) {
    await env.DB.prepare("INSERT INTO copia(id,hash,v,t,sz,dados) VALUES(?1,?2,1,?3,?4,?5)").bind(id, h, agora, dados.length, dados).run();
    return json2({ ok: true, v: 1, t: agora });
  }
  if (base !== c.v) return json2({ erro: "vers\xE3o antiga", v: c.v }, 409);
  const r = await env.DB.prepare("UPDATE copia SET v=v+1, t=?2, sz=?3, dados=?4 WHERE id=?1 AND v=?5").bind(id, agora, dados.length, dados, c.v).run();
  if (!r.meta || !r.meta.changes) return json2({ erro: "vers\xE3o antiga", v: c.v + 1 }, 409);
  return json2({ ok: true, v: c.v + 1, t: agora });
}
__name(tratarCopia, "tratarCopia");
async function limparCopia(env) {
  await tabelas(env);
  await env.DB.prepare("DELETE FROM copia WHERE t < ?1").bind(Date.now() - 400 * DIA4).run();
}
__name(limparCopia, "limparCopia");

// worker.js
var KEYS = /* @__PURE__ */ new Set(["toilets", "shower", "parking", "gate", "rest", "cafe", "shop"]);
var VALS = /* @__PURE__ */ new Set(["free", "paid", "tag", "no", "yes"]);
var MAX_MARCAS = 500;
var MAX_BODY = 2e5;
var CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Max-Age": "86400" };
var json = /* @__PURE__ */ __name((o, s4 = 200, extra = {}) => new Response(JSON.stringify(o), { status: s4, headers: { "Content-Type": "application/json; charset=utf-8", ...CORS, ...extra } }), "json");
var str = /* @__PURE__ */ __name((x, n) => typeof x === "string" ? x.slice(0, n) : "", "str");
var cellOf = /* @__PURE__ */ __name((ll) => Array.isArray(ll) && ll.length === 2 && isFinite(ll[0]) && isFinite(ll[1]) && Math.abs(ll[1]) <= 90 && Math.abs(ll[0]) <= 180 ? Math.round(ll[1] / 5e-4) + ":" + Math.round(ll[0] / 5e-4 * Math.cos(ll[1] * Math.PI / 180)) : null, "cellOf");
var pronto11 = false;
async function tabelas2(env) {
  if (pronto11) return;
  await env.DB.batch([
    env.DB.prepare("CREATE TABLE IF NOT EXISTS poi (id TEXT PRIMARY KEY, cell TEXT, lon REAL, lat REAL, nome TEXT, tipo TEXT, t INTEGER)"),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS poi_cell ON poi(cell)"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS voto (poi TEXT NOT NULL, k TEXT NOT NULL, dev TEXT NOT NULL, v TEXT NOT NULL, cell TEXT, t INTEGER NOT NULL, PRIMARY KEY (poi, k, dev))"),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS voto_cell ON voto(cell)"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS vel (la INTEGER, lo INTEGER, d INTEGER, soma REAL, n INTEGER, t INTEGER, PRIMARY KEY (la, lo, d))"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS evit (la INTEGER, lo INTEGER, d INTEGER, dev TEXT, t INTEGER, PRIMARY KEY (la, lo, d, dev))"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS parq (poi TEXT, dev TEXT, wd INTEGER, h INTEGER, e TEXT, t INTEGER, PRIMARY KEY (poi, dev, wd, h))"),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS parq_poi ON parq(poi, t)"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS cota (dia TEXT PRIMARY KEY, n INTEGER)")
  ]);
  pronto11 = true;
}
__name(tabelas2, "tabelas");
async function post(req, env) {
  const len = +(req.headers.get("Content-Length") || 0);
  if (len > MAX_BODY) return json({ erro: "demasiado grande" }, 413);
  let b;
  try {
    const txt = await req.text();
    if (txt.length > MAX_BODY) return json({ erro: "demasiado grande" }, 413);
    b = JSON.parse(txt);
  } catch (e) {
    return json({ erro: "JSON inv\xE1lido" }, 400);
  }
  const dev = str(b && b.dev, 64);
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(dev)) return json({ erro: "dev inv\xE1lido" }, 400);
  const lista = Array.isArray(b.marcas) ? b.marcas.slice(-MAX_MARCAS) : [];
  if (!lista.length) return json({ ok: true, gravadas: 0 });
  const agora = Date.now(), st = [], pois = /* @__PURE__ */ new Map();
  for (const m of lista) {
    if (!m || typeof m !== "object") continue;
    const id = str(m.id, 120), k = str(m.k, 16), v = m.v == null ? null : str(m.v, 8);
    if (!id || !KEYS.has(k) || v !== null && !VALS.has(v)) continue;
    const t = Math.min(isFinite(m.t) ? Math.floor(m.t) : agora, agora);
    const ll = Array.isArray(m.ll) ? [Number(m.ll[0]), Number(m.ll[1])] : null, cell = cellOf(ll);
    if (cell) pois.set(id, [id, cell, ll[0], ll[1], str(m.nome, 120), str(m.tipo, 40), t]);
    if (v === null) st.push(env.DB.prepare("DELETE FROM voto WHERE poi=?1 AND k=?2 AND dev=?3 AND t<=?4").bind(id, k, dev, t));
    else st.push(env.DB.prepare("INSERT INTO voto(poi,k,dev,v,cell,t) VALUES(?1,?2,?3,?4,?5,?6) ON CONFLICT(poi,k,dev) DO UPDATE SET v=excluded.v, cell=COALESCE(excluded.cell, voto.cell), t=excluded.t WHERE excluded.t>=voto.t").bind(id, k, dev, v, cell, t));
  }
  for (const p of pois.values()) st.push(env.DB.prepare("INSERT INTO poi(id,cell,lon,lat,nome,tipo,t) VALUES(?1,?2,?3,?4,?5,?6,?7) ON CONFLICT(id) DO UPDATE SET cell=excluded.cell, lon=excluded.lon, lat=excluded.lat, nome=CASE WHEN excluded.nome<>'' THEN excluded.nome ELSE poi.nome END, tipo=CASE WHEN excluded.tipo<>'' THEN excluded.tipo ELSE poi.tipo END, t=excluded.t").bind(...p));
  if (st.length) await env.DB.batch(st);
  return json({ ok: true, gravadas: st.length - pois.size });
}
__name(post, "post");
async function get(url, env) {
  const id = str(url.searchParams.get("id") || "", 120);
  if (!id) return json({ erro: "falta id" }, 400);
  const p = await env.DB.prepare("SELECT cell FROM poi WHERE id=?1").bind(id).first();
  const q = p && p.cell ? env.DB.prepare("SELECT k, v, COUNT(*) AS n, MAX(t) AS t FROM (SELECT k, dev, v, MAX(t) AS t FROM voto WHERE poi=?1 OR cell=?2 GROUP BY k, dev) GROUP BY k, v").bind(id, p.cell) : env.DB.prepare("SELECT k, v, COUNT(*) AS n, MAX(t) AS t FROM voto WHERE poi=?1 GROUP BY k, v").bind(id);
  const { results } = await q.all(), marcas = {};
  for (const r of results || []) {
    const a = marcas[r.k] || (marcas[r.k] = { v: r.v, n: 0, _n: -1, _t: 0 });
    a.n += r.n;
    if (r.n > a._n || r.n === a._n && r.t > a._t) {
      a.v = r.v;
      a._n = r.n;
      a._t = r.t;
    }
  }
  for (const k in marcas) {
    delete marcas[k]._n;
    delete marcas[k]._t;
  }
  return json({ marcas }, 200, { "Cache-Control": "public, max-age=60" });
}
__name(get, "get");
var G3 = 2e-3;
var MAX_ITENS = 1500;
var COTA_VEL = 6e4;
var cel = /* @__PURE__ */ __name((c) => {
  const m = /^(-?\d{1,6}):(-?\d{1,6})$/.exec(typeof c === "string" ? c : "");
  if (!m) return null;
  const la = +m[1], lo = +m[2];
  return Math.abs(la * G3) <= 90 && Math.abs(lo * G3) <= 180 ? [la, lo] : null;
}, "cel");
var dir = /* @__PURE__ */ __name((d) => Number.isInteger(d) && d >= 0 && d <= 7 ? d : null, "dir");
var bbox = /* @__PURE__ */ __name((url) => {
  const b = (url.searchParams.get("bbox") || "").split(",").map(Number);
  if (b.length !== 4 || b.some((x) => !isFinite(x))) return null;
  const [x1, y1, x2, y2] = b;
  if (Math.abs(x2 - x1) > 1 || Math.abs(y2 - y1) > 1) return null;
  return [Math.floor(Math.min(y1, y2) / G3), Math.ceil(Math.max(y1, y2) / G3), Math.floor(Math.min(x1, x2) / G3), Math.ceil(Math.max(x1, x2) / G3)];
}, "bbox");
async function aprender(req, env) {
  let b;
  try {
    const txt = await req.text();
    if (txt.length > MAX_BODY) return json({ erro: "demasiado grande" }, 413);
    b = JSON.parse(txt);
  } catch (e) {
    return json({ erro: "JSON inv\xE1lido" }, 400);
  }
  const dev = str(b && b.dev, 64);
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(dev)) return json({ erro: "dev inv\xE1lido" }, 400);
  const agora = Date.now(), st = [];
  const dia = new Date(agora).toISOString().slice(0, 10);
  const usadas = (await env.DB.prepare("SELECT n FROM cota WHERE dia=?1").bind(dia).first() || {}).n || 0;
  const velOk = usadas < COTA_VEL;
  for (const x of (velOk && Array.isArray(b.vel) ? b.vel : []).slice(0, MAX_ITENS)) {
    const c = x && cel(x.c), d = x && dir(x.d), v = x && Number(x.v), n = x && Math.min(Math.max(1, Math.floor(Number(x.n) || 1)), 60);
    if (!c || d === null || !(v >= 3 && v <= 130)) continue;
    st.push(env.DB.prepare("INSERT INTO vel(la,lo,d,soma,n,t) VALUES(?1,?2,?3,?4,?5,?6) ON CONFLICT(la,lo,d) DO UPDATE SET soma=vel.soma+excluded.soma, n=vel.n+excluded.n, t=excluded.t").bind(c[0], c[1], d, v * n, n, agora));
  }
  for (const x of (Array.isArray(b.evit) ? b.evit : []).slice(0, 200)) {
    const c = x && cel(x.c), d = x && dir(x.d);
    if (!c || d === null) continue;
    st.push(env.DB.prepare("INSERT INTO evit(la,lo,d,dev,t) VALUES(?1,?2,?3,?4,?5) ON CONFLICT(la,lo,d,dev) DO UPDATE SET t=excluded.t").bind(c[0], c[1], d, dev, agora));
  }
  for (const x of (Array.isArray(b.parque) ? b.parque : []).slice(0, 50)) {
    const id = x && str(x.id, 120), e = x && str(x.e, 8);
    if (!id || !/^(cheio|meio|livre)$/.test(e)) continue;
    const t = Math.min(isFinite(x.t) ? Math.floor(x.t) : agora, agora), dt = new Date(t);
    const wd = Number.isInteger(x.wd) && x.wd >= 0 && x.wd <= 6 ? x.wd : new Date(t + 36e5).getUTCDay();
    const h = Number.isInteger(x.h) && x.h >= 0 && x.h <= 23 ? x.h : new Date(t + 36e5).getUTCHours();
    st.push(env.DB.prepare("INSERT INTO parq(poi,dev,wd,h,e,t) VALUES(?1,?2,?3,?4,?5,?6) ON CONFLICT(poi,dev,wd,h) DO UPDATE SET e=excluded.e, t=excluded.t").bind(id, dev, wd, h, e, t));
  }
  if (st.length) st.push(env.DB.prepare("INSERT INTO cota(dia,n) VALUES(?1,?2) ON CONFLICT(dia) DO UPDATE SET n=cota.n+excluded.n").bind(dia, st.length + 1));
  for (let i = 0; i < st.length; i += 100) await env.DB.batch(st.slice(i, i + 100));
  return json({ ok: true, gravadas: st.length, ...velOk ? {} : { vel: "cota do dia cheia" } });
}
__name(aprender, "aprender");
async function velocidades(url, env) {
  const q = bbox(url);
  if (!q) return json({ erro: "bbox inv\xE1lida (m\xE1x. 1\xB0)" }, 400);
  const { results } = await env.DB.prepare("SELECT la, lo, d, soma, n FROM vel WHERE la BETWEEN ?1 AND ?2 AND lo BETWEEN ?3 AND ?4 AND n >= 5 LIMIT 20000").bind(...q).all();
  return json({ g: G3, cel: (results || []).map((r) => ({ c: r.la + ":" + r.lo, d: r.d, v: Math.round(r.soma / r.n), n: r.n })) }, 200, { "Cache-Control": "public, max-age=3600" });
}
__name(velocidades, "velocidades");
async function evitados(url, env) {
  const q = bbox(url);
  if (!q) return json({ erro: "bbox inv\xE1lida (m\xE1x. 1\xB0)" }, 400);
  const { results } = await env.DB.prepare("SELECT la, lo, d, COUNT(*) AS m FROM evit WHERE la BETWEEN ?1 AND ?2 AND lo BETWEEN ?3 AND ?4 GROUP BY la, lo, d HAVING m >= 3 LIMIT 5000").bind(...q).all();
  return json({ g: G3, cel: (results || []).map((r) => ({ c: r.la + ":" + r.lo, d: r.d, m: r.m })) }, 200, { "Cache-Control": "public, max-age=3600" });
}
__name(evitados, "evitados");
async function parques(url, env) {
  const id = str(url.searchParams.get("id") || "", 120);
  if (!id) return json({ erro: "falta id" }, 400);
  const desde = Date.now() - 2 * 36e5;
  const r1 = await env.DB.prepare("SELECT e, COUNT(*) AS n, MAX(t) AS t FROM parq WHERE poi=?1 AND t>=?2 GROUP BY e ORDER BY n DESC, t DESC").bind(id, desde).all();
  const a = (r1.results || [])[0];
  const r2 = await env.DB.prepare("SELECT wd, h, SUM(CASE WHEN e='cheio' THEN 1.0 WHEN e='meio' THEN 0.5 ELSE 0 END) AS c, COUNT(*) AS n FROM parq WHERE poi=?1 GROUP BY wd, h").bind(id).all();
  const horas = {};
  for (const r of r2.results || []) horas[r.wd + "-" + r.h] = { cheio: Math.round(r.c / r.n * 100) / 100, n: r.n };
  return json({ agora: a ? { e: a.e, n: a.n, t: a.t } : null, horas }, 200, { "Cache-Control": "public, max-age=120" });
}
__name(parques, "parques");
async function limpar(env) {
  await tabelas2(env);
  const agora = Date.now();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM parq WHERE t < ?1").bind(agora - 180 * 864e5),
    env.DB.prepare("DELETE FROM evit WHERE t < ?1").bind(agora - 120 * 864e5),
    env.DB.prepare("DELETE FROM cota WHERE dia < ?1").bind(new Date(agora - 7 * 864e5).toISOString().slice(0, 10))
  ]);
}
__name(limpar, "limpar");
var worker_default = {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    try {
      if (url.pathname === "/teste" || url.pathname.startsWith("/teste/")) {
        const RAW = "https://raw.githubusercontent.com/aventorgo/aventor-mapas/apk-teste/";
        let v = url.pathname.replace(/^\/teste\/?/, "").replace(/\/$/, "").replace(/^v/i, "");
        if (!v) {
          const r2 = await fetch(RAW + "versao.json", { cf: { cacheTtl: 300 } });
          const j = r2.ok ? await r2.json().catch(() => null) : null;
          v = j && j.version;
        }
        if (!/^\d+(\.\d+)*$/.test(v || "")) return new Response("Vers\xE3o n\xE3o encontrada", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
        return new Response(null, { status: 302, headers: { Location: RAW + "AVENTOR.teste.v" + v + ".apk", "Cache-Control": "no-store" } });
      }
      if (url.pathname.startsWith("/a/")) return paginaConvite(url.pathname, req);
      if (url.pathname === "/v1/saude") {
        if (env.DB) await tabelas2(env);
        return json({ ok: true, servico: "aventor-marcas", versao: 19, base: !!env.DB });
      }
      if (url.pathname === "/v1/config") return json({ rotas: String(env.ROTAS_URL || "") }, 200, { "Cache-Control": "public, max-age=600" });
      if (url.pathname === "/v1/poi-marcas") {
        if (!env.DB) return json({ erro: "base de dados DB n\xE3o ligada" }, 500);
        await tabelas2(env);
        if (req.method === "POST") return await post(req, env);
        if (req.method === "GET") return await get(url, env);
        return json({ erro: "m\xE9todo n\xE3o suportado" }, 405);
      }
      if (url.pathname === "/v1/portoes") {
        if (!env.DB) return json({ erro: "base de dados DB n\xE3o ligada" }, 500);
        const [o, st] = req.method === "POST" ? await postPortoes(req, env) : req.method === "GET" ? await getPortoes(url, env) : [{ erro: "m\xE9todo n\xE3o suportado" }, 405];
        return json(o, st || 200, req.method === "GET" ? { "Cache-Control": "public, max-age=300" } : {});
      }
      if (url.pathname === "/v1/placas") {
        if (!env.DB) return json({ erro: "base de dados DB n\xE3o ligada" }, 500);
        const [o, st] = req.method === "POST" ? await postPlacas(req, env) : req.method === "GET" ? await getPlacas(url, env) : [{ erro: "m\xE9todo n\xE3o suportado" }, 405];
        return json(o, st || 200, req.method === "GET" ? { "Cache-Control": "public, max-age=600" } : {});
      }
      if (url.pathname === "/v1/bloqueios") {
        if (!env.DB) return json({ erro: "base de dados DB n\xE3o ligada" }, 500);
        const [o, st] = req.method === "POST" ? await postBloq(req, env) : req.method === "GET" ? await getBloq(url, env) : [{ erro: "m\xE9todo n\xE3o suportado" }, 405];
        return json(o, st || 200, req.method === "GET" ? { "Cache-Control": "public, max-age=60" } : {});
      }
      if (url.pathname === "/v1/chamadas") return env.TOQUE && env.DB ? abrirChamadas(req, url, env) : json({ erro: "chamadas n\xE3o ligadas" }, 503);
      if (url.pathname === "/v1/alertas") {
        if (!env.DB) return json({ erro: "base de dados DB n\xE3o ligada" }, 500);
        const [o, st] = req.method === "POST" ? await postAlertas(req, env) : req.method === "GET" ? await getAlertas(url, env) : [{ erro: "m\xE9todo n\xE3o suportado" }, 405];
        return json(o, st || 200, req.method === "GET" ? { "Cache-Control": "public, max-age=30" } : {});
      }
      if (url.pathname === "/v1/sinais") {
        if (!env.DB) return json({ erro: "base de dados DB n\xE3o ligada" }, 500);
        const [o, st] = req.method === "POST" ? await postSinais(req, env) : req.method === "GET" ? await getSinais(url, env) : [{ erro: "m\xE9todo n\xE3o suportado" }, 405];
        return json(o, st || 200, req.method === "GET" ? { "Cache-Control": "public, max-age=300" } : {});
      }
      if (url.pathname.startsWith("/v1/opinioes")) {
        if (!env.DB) return json({ erro: "base de dados DB n\xE3o ligada" }, 500);
        const [o, st, h, raw] = await tratarOpinioes(url.pathname, req, url, env);
        if (o === "RAW") return new Response(raw, { status: st, headers: { ...CORS, ...h } });
        return json(o, st || 200, h || {});
      }
      if (url.pathname === "/v1/fronteiras") {
        if (!env.DB) return json({ erro: "base de dados DB n\xE3o ligada" }, 500);
        const [o, st] = req.method === "POST" ? await postFronteiras(req, env) : req.method === "GET" ? await getFronteiras(url, env) : [{ erro: "m\xE9todo n\xE3o suportado" }, 405];
        return json(o, st || 200, req.method === "GET" ? { "Cache-Control": "public, max-age=120" } : {});
      }
      if (rotaCopia(url.pathname)) {
        if (!env.DB) return json({ erro: "base de dados DB n\xE3o ligada" }, 500);
        return tratarCopia(req, env, url.pathname, (o, st, ex) => json(o, st, Object.assign({ "Cache-Control": "no-store" }, ex || {})));
      }
      const fc = rotaContas(url.pathname);
      if (fc) {
        if (!env.DB) return json({ erro: "base de dados DB n\xE3o ligada" }, 500);
        const [o, st] = await tratarContas(fc, req, env);
        return json(o, st || 200, { "Cache-Control": "no-store" });
      }
      const fa = rotaAmigos(url.pathname);
      if (fa) {
        if (!env.DB) return json({ erro: "base de dados DB n\xE3o ligada" }, 500);
        const [o, st] = await tratarAmigos(fa, url.pathname, req, env);
        return json(o, st || 200, { "Cache-Control": "no-store" });
      }
      const rotas = { "/v1/aprender": ["POST", aprender], "/v1/velocidades": ["GET", velocidades], "/v1/evitados": ["GET", evitados], "/v1/parques": ["GET", parques] };
      const r = rotas[url.pathname];
      if (r) {
        if (!env.DB) return json({ erro: "base de dados DB n\xE3o ligada" }, 500);
        if (req.method !== r[0]) return json({ erro: "m\xE9todo n\xE3o suportado" }, 405);
        await tabelas2(env);
        return await (r[0] === "POST" ? r[1](req, env) : r[1](url, env));
      }
      return json({ erro: "n\xE3o encontrado" }, 404);
    } catch (e) {
      return json({ erro: "erro interno" }, 500);
    }
  },
  async scheduled(ev, env, ctx) {
    if (env.DB) ctx.waitUntil(Promise.all([limpar(env), limparAmigos(env), limparPortoes(env), limparContas(env), limparPlacas(env), limparBloq(env), limparOpinioes(env), limparFronteiras(env), limparCopia(env), limparSinais(env), limparAlertas(env), limparChamadas(env)]));
  }
};

// ../../../../tmp/wr/node_modules/wrangler/templates/middleware/middleware-ensure-req-body-drained.ts
var drainBody = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } finally {
    try {
      if (request.body !== null && !request.bodyUsed) {
        const reader = request.body.getReader();
        while (!(await reader.read()).done) {
        }
      }
    } catch (e) {
      console.error("Failed to drain the unused request body.", e);
    }
  }
}, "drainBody");
var middleware_ensure_req_body_drained_default = drainBody;

// ../../../../tmp/wr/node_modules/wrangler/templates/middleware/middleware-miniflare3-json-error.ts
function reduceError(e) {
  return {
    name: e?.name,
    message: e?.message ?? String(e),
    stack: e?.stack,
    cause: e?.cause === void 0 ? void 0 : reduceError(e.cause)
  };
}
__name(reduceError, "reduceError");
var jsonError = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } catch (e) {
    const error = reduceError(e);
    const body = JSON.stringify(error);
    const headers = {
      "Content-Type": "application/json",
      "MF-Experimental-Error-Stack": "true"
    };
    const encoded = encodeURIComponent(body);
    if (encoded.length <= 8192) {
      headers["MF-Experimental-Error-Stack-Payload"] = encoded;
    }
    return new Response(body, { status: 500, headers });
  }
}, "jsonError");
var middleware_miniflare3_json_error_default = jsonError;

// .wrangler/tmp/bundle-BcDgrj/middleware-insertion-facade.js
var __INTERNAL_WRANGLER_MIDDLEWARE__ = [
  middleware_ensure_req_body_drained_default,
  middleware_miniflare3_json_error_default
];
var middleware_insertion_facade_default = worker_default;

// ../../../../tmp/wr/node_modules/wrangler/templates/middleware/common.ts
var __facade_middleware__ = [];
function __facade_register__(...args) {
  __facade_middleware__.push(...args.flat());
}
__name(__facade_register__, "__facade_register__");
function __facade_invokeChain__(request, env, ctx, dispatch, middlewareChain) {
  const [head, ...tail] = middlewareChain;
  const middlewareCtx = {
    dispatch,
    next(newRequest, newEnv) {
      return __facade_invokeChain__(newRequest, newEnv, ctx, dispatch, tail);
    }
  };
  return head(request, env, ctx, middlewareCtx);
}
__name(__facade_invokeChain__, "__facade_invokeChain__");
function __facade_invoke__(request, env, ctx, dispatch, finalMiddleware) {
  return __facade_invokeChain__(request, env, ctx, dispatch, [
    ...__facade_middleware__,
    finalMiddleware
  ]);
}
__name(__facade_invoke__, "__facade_invoke__");

// .wrangler/tmp/bundle-BcDgrj/middleware-loader.entry.ts
var __Facade_ScheduledController__ = class ___Facade_ScheduledController__ {
  constructor(scheduledTime, cron, noRetry) {
    this.scheduledTime = scheduledTime;
    this.cron = cron;
    this.#noRetry = noRetry;
  }
  scheduledTime;
  cron;
  static {
    __name(this, "__Facade_ScheduledController__");
  }
  #noRetry;
  noRetry() {
    if (!(this instanceof ___Facade_ScheduledController__)) {
      throw new TypeError("Illegal invocation");
    }
    this.#noRetry();
  }
};
function wrapExportedHandler(worker) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return worker;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  const fetchDispatcher = /* @__PURE__ */ __name(function(request, env, ctx) {
    if (worker.fetch === void 0) {
      throw new Error("Handler does not export a fetch() function.");
    }
    return worker.fetch(request, env, ctx);
  }, "fetchDispatcher");
  return {
    ...worker,
    fetch(request, env, ctx) {
      const dispatcher = /* @__PURE__ */ __name(function(type, init) {
        if (type === "scheduled" && worker.scheduled !== void 0) {
          const controller = new __Facade_ScheduledController__(
            Date.now(),
            init.cron ?? "",
            () => {
            }
          );
          return worker.scheduled(controller, env, ctx);
        }
      }, "dispatcher");
      return __facade_invoke__(request, env, ctx, dispatcher, fetchDispatcher);
    }
  };
}
__name(wrapExportedHandler, "wrapExportedHandler");
function wrapWorkerEntrypoint(klass) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return klass;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  return class extends klass {
    #fetchDispatcher = /* @__PURE__ */ __name((request, env, ctx) => {
      this.env = env;
      this.ctx = ctx;
      if (super.fetch === void 0) {
        throw new Error("Entrypoint class does not define a fetch() function.");
      }
      return super.fetch(request);
    }, "#fetchDispatcher");
    #dispatcher = /* @__PURE__ */ __name((type, init) => {
      if (type === "scheduled" && super.scheduled !== void 0) {
        const controller = new __Facade_ScheduledController__(
          Date.now(),
          init.cron ?? "",
          () => {
          }
        );
        return super.scheduled(controller);
      }
    }, "#dispatcher");
    fetch(request) {
      return __facade_invoke__(
        request,
        this.env,
        this.ctx,
        this.#dispatcher,
        this.#fetchDispatcher
      );
    }
  };
}
__name(wrapWorkerEntrypoint, "wrapWorkerEntrypoint");
var WRAPPED_ENTRY;
if (typeof middleware_insertion_facade_default === "object") {
  WRAPPED_ENTRY = wrapExportedHandler(middleware_insertion_facade_default);
} else if (typeof middleware_insertion_facade_default === "function") {
  WRAPPED_ENTRY = wrapWorkerEntrypoint(middleware_insertion_facade_default);
}
var middleware_loader_entry_default = WRAPPED_ENTRY;
export {
  Toque,
  __INTERNAL_WRANGLER_MIDDLEWARE__,
  middleware_loader_entry_default as default
};
//# sourceMappingURL=worker.js.map
