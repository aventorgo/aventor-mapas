/* AVENTOR – chamadas de voz e vídeo entre amigos (22/12/2026). Plano grátis: Durable Object com SQLite e WebSocket hibernado.
   O som e a imagem vão direto de um telemóvel para o outro (WebRTC, cifrado). O servidor só faz tocar e troca os dados da ligação.

   GET /v1/chamadas?d=<dev>  (WebSocket). Um objeto por telemóvel. "ping" -> "pong" sem acordar o objeto.
   1.ª mensagem: { t:'entrar', chave }                       -> { t:'pronto' }   (chave errada: fecha com 4001)
   Ligar:        { t:'ligar', id, para:<apelido>, video }    -> { t:'chama', id, online, antiga, gelo }   e o amigo recebe { t:'toca', id, de, nome, cor, video, gelo }
   Durante:      { t:'atende'|'sdp'|'ice'|'estado', id, … }  -> chega igual ao outro lado
   Rede difícil: { t:'gelo', id }                            -> os dois recebem { t:'gelo', id, gelo } com o servidor de passagem (TURN), se existir
   Fim:          { t:'fim', id, motivo }                     -> o outro recebe o mesmo; motivo 'perdida' com o amigo desligado deixa uma mensagem no chat
   On-line (v22): { t:'ver', on }                            -> guarda se o app está aberto (visível ou a navegar); 'entrar' com ver:false = ligado mas escondido
                 v44: on:false (app em segundo plano) já não esconde; v46: continua on-line até 12 h depois do último sinal (FICA), mesmo com a ligação cortada, porque o telemóvel corta-a ao sair do ecrã; fechar o app não se distingue disso. Só off:true é imediato. v47: POST /v1/chamadas { dev, chave } = app fechado de vez, também imediato
                  off:true em 'entrar' ou 'ver' (v24) = escolheu ficar off-line: não toca, quem liga recebe online:false e fica a chamada perdida
                  { t:'quem' }                               -> { t:'ligados', n:[apelidos] }   só amigos aceites, e só se os dois não estiverem invisíveis ("Quem me vê"); quem escolheu ficar off-line não aparece a ninguém
   Pedido de ajuda (v31): o servidor manda { t:'msg' }       -> o app faz já um sync e recebe a mensagem
   Vários aparelhos da mesma pessoa (v58): todos ligam ao mesmo objeto, cada um com o seu ap em 'entrar'. Só a ligação velha do mesmo ap é fechada. A chamada toca em todos;
   quem atende ou recusa cala os outros com { t:'fim', motivo:'noutro' }. off:true num deles (com offT) vale para todos; fechar um só tira do on-line se não houver outro aberto.
   antiga:true = o amigo nunca abriu uma versão com chamadas (desde a v20).
   Amigo sem o app aberto: online:false e fica "📞 Chamada perdida" no chat.

   Servidor de passagem com conta fixa (v34, ExpressTURN, plano grátis; ver no registo se não pede cartão): segredos TURN_HOST, TURN_USER e TURN_PASS. Vai logo no 'toca' e no 'chama':
   a ligação direta continua a ter prioridade e a passagem só é usada quando as redes não deixam. Serve também às versões do app já instaladas.
   TURN da Cloudflare (opcional, pede cartão): segredos TURN_KEY_ID e TURN_KEY_API_TOKEN no Worker. Grátis até 1000 GB; GELO_MES trava muito antes disso. */
import { DurableObject } from 'cloudflare:workers';
import { quem, tabelasAmigos, normNick, decideOff } from './amigos.js';

const STUN = [{ urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'] }];
const MAX_MSG = 40000, LIGAR_10MIN = 20, GELO_DIA = 30, GELO_MES = 900;   // 900 passagens × 1 h × ~0,55 GB (vídeo nos dois sentidos) ≈ 500 GB: metade do grátis
const PASSA = new Set(['atende', 'sdp', 'ice', 'estado']);
const idOk = x => typeof x === 'string' && /^[A-Za-z0-9_-]{8,40}$/.test(x);

export async function abrirChamadas(req, url, env) {
  const d = url.searchParams.get('d') || '';
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(d)) return new Response('d', { status: 400 });
  if (req.headers.get('Upgrade') !== 'websocket') return new Response('websocket', { status: 426 });
  await tabelasAmigos(env); const u = await env.DB.prepare('SELECT uniu FROM us WHERE dev=?1').bind(d).first();
  return env.TOQUE.get(env.TOQUE.idFromName(u && u.uniu || d)).fetch(req);
}

/* v47: POST /v1/chamadas { dev, chave } = o app foi fechado de vez: off-line na hora */
export async function fechouApp(req, env) {
  let b; try { b = await req.json(); } catch (e) { return [{ erro: 'pedido inválido' }, 400]; }
  await tabelasAmigos(env); const u = await quem(env, b || {}, false); if (!u) return [{ erro: 'chave' }, 401];
  await env.TOQUE.get(env.TOQUE.idFromName(u.dev)).fechou(u.dev, apOk(b.ap) || u.app); return [{ ok: true }, 200];
}

const apOk = x => (typeof x === 'string' && /^[A-Za-z0-9_-]{6,64}$/.test(x) ? x : '');
/* conta fixa: sempre a mesma, sem pedido nem contagem; vazio enquanto os segredos não existirem */
const fixa = env => { const h = String(env.TURN_HOST || '').trim().replace(/^turns?:/, '').replace(/\?.*$/, ''); return h && env.TURN_USER && env.TURN_PASS ? [...STUN, { urls: ['udp', 'tcp'].map(p => 'turn:' + (/:\d+$/.test(h) ? h : h + ':3478') + '?transport=' + p), username: env.TURN_USER.trim(), credential: env.TURN_PASS.trim() }] : null; };
/* servidor de passagem para redes que não deixam a ligação direta; devolve null se não estiver configurado ou no limite */
async function passagem(env, dev) {
  const f = fixa(env); if (f) return f;
  if (!env.TURN_KEY_ID || !env.TURN_KEY_API_TOKEN) return null;
  const hoje = new Date().toISOString().slice(0, 10);
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS gelo (dia TEXT NOT NULL, dev TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (dia, dev))').run();
  const n = await env.DB.prepare('SELECT (SELECT n FROM gelo WHERE dia=?1 AND dev=?2) AS eu, (SELECT SUM(n) FROM gelo WHERE dia>=?3) AS mes').bind(hoje, dev, hoje.slice(0, 8) + '01').first();
  if ((n.eu || 0) >= GELO_DIA || (n.mes || 0) >= GELO_MES) return null;
  // conta antes de pedir: nunca passa do limite mesmo com pedidos ao mesmo tempo
  await env.DB.prepare('INSERT INTO gelo(dia,dev,n) VALUES(?1,?2,1) ON CONFLICT(dia,dev) DO UPDATE SET n=n+1').bind(hoje, dev).run();
  const r = await fetch('https://rtc.live.cloudflare.com/v1/turn/keys/' + env.TURN_KEY_ID + '/credentials/generate-ice-servers', {
    method: 'POST', headers: { Authorization: 'Bearer ' + env.TURN_KEY_API_TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify({ ttl: 3600 }) });
  if (!r.ok) return null;
  const j = await r.json().catch(() => null); return j && Array.isArray(j.iceServers) ? j.iceServers : null;
}
export async function limparChamadas(env) {
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS gelo (dia TEXT NOT NULL, dev TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (dia, dev))').run();
  await tabLigado(env); await env.DB.prepare('DELETE FROM ligado WHERE t < ?1').bind(Date.now() - 7 * 86400000).run();
  await env.DB.prepare('DELETE FROM gelo WHERE dia < ?1').bind(new Date(Date.now() - 40 * 86400000).toISOString().slice(0, 10)).run();
}

/* quem tem o app aberto: uma linha por telemóvel ligado, escrita só quando abre ou fecha */
let temLigado = false;
async function tabLigado(env) { if (!temLigado) { await env.DB.prepare('CREATE TABLE IF NOT EXISTS ligado (dev TEXT PRIMARY KEY, t INTEGER)').run(); temLigado = true; } }
const FICA = 12 * 3600000;   // v46: com o app aberto e o botão em On-line, o amigo aparece on-line mesmo que o telemóvel suspenda o app ou corte a ligação ao trocar de ecrã; só ao fim de 12 h sem sinal nenhum deixa de contar

export class Toque extends DurableObject {
  constructor(ctx, env) { super(ctx, env); ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong')); }

  async fetch(req) {
    const d = new URL(req.url).searchParams.get('d');
    const soltos = this.ctx.getWebSockets().filter(w => !(w.deserializeAttachment() || {}).ok);
    while (soltos.length >= 4) this.fecha(soltos.shift(), 4001);   // quem não se identifica não acumula
    const [cliente, meu] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(meu); meu.serializeAttachment({ d, ok: false });
    return new Response(null, { status: 101, webSocket: cliente });
  }
  fecha(ws, c) { try { ws.close(c, ''); } catch (e) { } }
  manda(ws, o) { try { ws.send(JSON.stringify(o)); return 1; } catch (e) { return 0; } }
  dentro() { return this.ctx.getWebSockets().filter(w => w.readyState === 1 && (w.deserializeAttachment() || {}).ok); }

  /* chamado pelo objeto do outro telemóvel; com quem = chamada nova. Devolve quantas ligações receberam */
  entregar(m, com) {
    let n = 0;
    for (const ws of this.dentro()) {
      const a = ws.deserializeAttachment();
      if (com && a.off) continue;
      if (com) { a.c = [...(a.c || []).filter(x => x.id !== com.id), com].slice(-4); ws.serializeAttachment(a); }
      else if (!(a.c || []).some(x => x.id === m.id)) continue;
      else if (m.t === 'fim') { a.c = a.c.filter(x => x.id !== m.id); ws.serializeAttachment(a); }
      n += this.manda(ws, m);
    }
    return n;
  }
  /* v31: há um pedido de ajuda para este telemóvel: o app vai buscá-lo já (mesmo com off-line escolhido, tal como as mensagens) */
  acorda() { let n = 0; for (const w of this.dentro()) n += this.manda(w, { t: 'msg' }); return n; }
  /* este telemóvel já abriu alguma vez uma versão com chamadas? */
  async viu() { return !!(await this.ctx.storage.get('viu')); }
  /* ---------- on-line ---------- */
  sinal(w) { const p = this.ctx.getWebSocketAutoResponseTimestamp(w); return Math.max(w.deserializeAttachment().t0 || 0, p ? p.getTime() : 0); }
  async marca(dev, on) { await tabLigado(this.env); await this.env.DB.prepare(on ? 'INSERT INTO ligado(dev,t) VALUES(?1,?2) ON CONFLICT(dev) DO UPDATE SET t=?2' : 'DELETE FROM ligado WHERE dev=?1 AND ?2>0').bind(dev, Date.now()).run(); }
  /* perguntado pelo objeto de um amigo: vale o último sinal, com a ligação aberta ou já cortada; velho demais, sai da lista */
  async aqui(dev) {
    const on = this.dentro().filter(w => w.deserializeAttachment().on), t = on.length ? Math.max(...on.map(w => this.sinal(w))) : (await this.ctx.storage.get('saiu')) || 0;
    if (Date.now() - t < FICA) return true;
    if (!on.length) { await this.ctx.storage.delete('saiu'); await this.marca(dev, false); }   // ligação ainda aberta fica na lista: volta a contar assim que der sinal
    return false;
  }
  /* app fechado de vez: as ligações que restem já não contam; ao reabrir, 'entrar' põe-no on-line outra vez */
  async fechou(dev, ap) {
    for (const w of this.dentro()) { const a = w.deserializeAttachment(); if ((a.ap || a.d) !== ap) continue; a.on = false; w.serializeAttachment(a); this.fecha(w, 4000); }
    if (this.dentro().some(w => w.deserializeAttachment().on)) return;   // outro aparelho da mesma pessoa continua aberto
    await this.ctx.storage.delete('saiu'); await this.marca(dev, false);
  }
  /* v58: esta identidade passou a ser de outra: as ligações voltam a entrar já no objeto certo */
  async mudou(dev) { for (const w of this.dentro()) { const a = w.deserializeAttachment(); a.on = false; a.c = []; w.serializeAttachment(a); this.fecha(w, 4000); } await this.ctx.storage.delete('saiu'); await this.marca(dev, false); }
  /* a chamada deixa de tocar nos outros aparelhos; devolve em quantos tocava */
  cala(ws, id) { let n = 0; for (const w of this.dentro()) { if (w === ws) continue; const a = w.deserializeAttachment(), x = (a.c || []).find(y => y.id === id); if (!x || x.eu) continue; a.c = a.c.filter(y => y.id !== id); w.serializeAttachment(a); n += this.manda(w, { t: 'fim', id, motivo: 'noutro' }); } return n; }
  async quem(ws, a) {
    if (Date.now() - (a.q || 0) < 3000) return;
    const b = ws.deserializeAttachment(); b.q = Date.now(); ws.serializeAttachment(b); await tabLigado(this.env);
    const r = (await this.env.DB.prepare('SELECT u.dev,u.nick FROM am JOIN ligado l ON l.dev=am.b JOIN us u ON u.dev=am.b JOIN us e ON e.dev=?1 WHERE am.a=?1 AND am.estado=\'amigos\' AND u.vis<>\'invisivel\' AND e.vis<>\'invisivel\' LIMIT 40').bind(a.d).all()).results || [];
    const ok = await Promise.all(r.map(x => this.outro(x.dev).aqui(x.dev).catch(() => false)));
    this.manda(ws, { t: 'ligados', n: r.filter((x, i) => ok[i]).map(x => x.nick) });
  }
  async ver(ws, a, on, off) {
    if (!!a.off !== off) { const b = ws.deserializeAttachment(); b.off = off; ws.serializeAttachment(b); }
    const agora = Date.now(), l = (a.lv || []).filter(t => agora - t < 600000); if (!!a.on === on || on && l.length >= 40) return;
    const b = ws.deserializeAttachment(); b.on = on; b.t0 = agora; b.lv = [...l, agora].slice(-40); ws.serializeAttachment(b);
    if (!on && this.dentro().some(w => w.deserializeAttachment().on)) return;
    if (!on) await this.ctx.storage.delete('saiu'); await this.marca(a.d, on);
  }
  /* com a hora da escolha, off-line vale já em todos os aparelhos; on-line vale neste e os outros seguem quando sincronizarem */
  async verTodos(ws, a, m) {
    const u = await this.env.DB.prepare('SELECT dev,off,offt FROM us WHERE dev=?1').bind(a.d).first() || {}, antes = !!u.off, off = await decideOff(this.env, u, { off: m.off === true, offT: m.offT });
    await this.ver(ws, a, !off, off); if (off === antes || !m.offT) return;
    for (const w of this.dentro()) if (w !== ws) { if (off) await this.ver(w, w.deserializeAttachment(), false, true); this.manda(w, { t: 'msg' }); }
  }
  outro(dev) { return this.env.TOQUE.get(this.env.TOQUE.idFromName(dev)); }
  perdida(de, para, video) { return this.env.DB.prepare('INSERT INTO msg(de,para,t,at) VALUES(?1,?2,?3,?4)').bind(de, para, video ? '📞 Chamada de vídeo perdida' : '📞 Chamada perdida', Date.now()).run(); }

  async webSocketMessage(ws, txt) {
    const a = ws.deserializeAttachment() || {};
    if (typeof txt !== 'string' || txt.length > MAX_MSG) return this.fecha(ws, 1009);
    let m; try { m = JSON.parse(txt); } catch (e) { return; }
    if (!m || typeof m !== 'object') return;
    if (!a.ok) {
      if (m.t !== 'entrar') return this.fecha(ws, 4001);
      await tabelasAmigos(this.env);
      const u = await quem(this.env, { dev: a.d, chave: m.chave }, false);
      if (!u || !u.nick) return this.fecha(ws, 4001);
      const ap = apOk(m.ap) || a.d, gc = 'c' + ap, off = await decideOff(this.env, u, m), velhos = this.dentro().filter(w => { const x = w.deserializeAttachment(); return (x.ap || x.d) === ap; }), g = await this.ctx.storage.get(gc), c = (g && Date.now() - g.t < 120000 ? g.c : []).concat(velhos.flatMap(w => w.deserializeAttachment().c || [])).slice(-4);   // rede trocada a meio: a chamada continua na ligação nova
      if (g) await this.ctx.storage.delete(gc);
      velhos.forEach(w => this.fecha(w, 4000));
      ws.serializeAttachment({ d: u.dev, ap, ok: true, c, on: !off, off, t0: Date.now() }); this.manda(ws, { t: 'pronto' }); if (!off || !this.dentro().some(w => w.deserializeAttachment().on)) { await this.ctx.storage.delete('saiu'); await this.marca(u.dev, !off); }
      if (!await this.ctx.storage.get('viu')) await this.ctx.storage.put('viu', Date.now()); return;
    }
    if (m.t === 'ver') return this.verTodos(ws, a, m);
    if (m.t === 'quem') return this.quem(ws, a);
    if (!idOk(m.id)) return;
    if (m.t === 'ligar') return this.ligar(ws, a, m);
    const c = (a.c || []).find(x => x.id === m.id); if (!c) return;
    if (m.t === 'atende' && !c.eu) this.cala(ws, m.id);
    if (PASSA.has(m.t)) {
      const n = await this.outro(c.dev).entregar(m);
      if (!n && m.t === 'atende') this.manda(ws, { t: 'fim', id: m.id, motivo: 'caiu' });
    } else if (m.t === 'gelo') {
      const g = (await passagem(this.env, a.d).catch(() => null)), o = { t: 'gelo', id: m.id, gelo: g || STUN, passagem: !!g };
      await this.outro(c.dev).entregar(o); this.manda(ws, o);
    } else if (m.t === 'fim') {
      const b = ws.deserializeAttachment(); b.c = (b.c || []).filter(x => x.id !== m.id); ws.serializeAttachment(b);
      const motivo = ['recusada', 'ocupado', 'perdida', 'caiu', 'rede'].includes(m.motivo) ? m.motivo : 'fim';
      if (motivo === 'ocupado' && !c.eu && this.dentro().some(w => w !== ws && (w.deserializeAttachment().c || []).some(x => x.id === m.id && !x.eu))) return;   // ocupado neste, mas ainda toca noutro aparelho
      if (!c.eu) this.cala(ws, m.id);
      const n = await this.outro(c.dev).entregar({ t: 'fim', id: m.id, motivo });
      if (!n && motivo === 'perdida' && c.eu && !c.avisado) await this.perdida(a.d, c.dev, c.video);
    }
  }
  async ligar(ws, a, m) {
    const agora = Date.now(), l = (a.l || []).filter(t => agora - t < 600000);
    const nao = motivo => this.manda(ws, { t: 'fim', id: m.id, motivo });
    const muda = f => { const b = ws.deserializeAttachment(); f(b); ws.serializeAttachment(b); };   // lê e escreve sem esperas pelo meio: pedidos ao mesmo tempo não se apagam
    if (l.length >= LIGAR_10MIN) return nao('muitas');
    muda(b => { b.l = [...l, agora]; });
    const p = await this.env.DB.prepare('SELECT o.dev, e.nick AS n, e.nome, e.cor FROM us n JOIN us o ON o.dev=COALESCE(n.uniu,n.dev) JOIN am ON am.a=?1 AND am.b=o.dev AND am.estado=\'amigos\' JOIN us e ON e.dev=?1 WHERE n.nick=?2').bind(a.d, normNick(m.para)).first();
    if (!p) return nao('amigo');
    const video = !!m.video;
    muda(b => { b.c = [...(b.c || []).filter(y => y.id !== m.id), { id: m.id, dev: p.dev, video, eu: 1 }].slice(-4); });
    const n = await this.outro(p.dev).entregar({ t: 'toca', id: m.id, de: p.n, nome: p.nome, cor: p.cor, video, gelo: fixa(this.env) || STUN }, { id: m.id, dev: a.d, video });
    if (!n) { muda(b => { b.c = (b.c || []).map(y => (y.id === m.id ? { ...y, avisado: 1 } : y)); }); await this.perdida(a.d, p.dev, video); }
    const antiga = !n && !(await this.outro(p.dev).viu().catch(() => true));
    this.manda(ws, { t: 'chama', id: m.id, online: n > 0, antiga, gelo: fixa(this.env) || STUN });
  }
  async guarda(ws) { const a = ws.deserializeAttachment() || {}; if (a.ok && (a.c || []).length && !this.dentro().some(w => w !== ws && w.deserializeAttachment().ap === a.ap)) await this.ctx.storage.put('c' + (a.ap || a.d), { t: Date.now(), c: a.c }); }   // caiu a meio de uma chamada
  async saiu(ws) { const a = ws.deserializeAttachment() || {}; if (a.ok && a.on && !this.dentro().some(w => w !== ws)) await this.ctx.storage.put('saiu', this.sinal(ws)); }   // v46: não sai da lista; fica a hora do último sinal
  async webSocketClose(ws) { await this.saiu(ws); await this.guarda(ws); this.fecha(ws, 1000); }
  async webSocketError(ws) { await this.saiu(ws); await this.guarda(ws); this.fecha(ws, 1011); }
}
