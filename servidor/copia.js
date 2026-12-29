/* AVENTOR – cópia de segurança dos dados do motorista (v9, 21/12/2026, utilizador: "se eu mudar de aparelho" → "Sim").
   Rotas recentes, favoritos, perfil, camiões, empresas, documentos (só texto), gastos, ganhos, tacógrafo, configurações.
   O servidor NÃO consegue ler os dados: o telemóvel cifra tudo (ChaCha20 + HMAC-SHA256) com uma chave tirada do
   código de recuperação do motorista, que nunca sai do telemóvel. Aqui fica só um bloco opaco em base64.

   POST /v1/copia/guardar { id, auth, base, dados }  -> { ok, v, t }   (409 { v } se base != versão atual: o app junta e volta a enviar)
        1.º envio de um id cria a cópia com SHA-256(auth). dados = base64, no máximo MAX_DADOS caracteres.
   POST /v1/copia/ler     { id, auth, desde? }       -> { v, t, dados } | { vazio:true } | { v, igual:true } (desde == v)
   POST /v1/copia/apagar  { id, auth }               -> { ok }   (RGPD: apaga a cópia)
   id = 32 hex, auth = 64 hex (ambos derivados do código). 10 auth errados seguidos → 15 min bloqueado.
   Limpeza diária: cópias sem uso há mais de 2 anos (730 dias; 29/12/2026, antes 400).
   Espaço: ~20-60 KB por motorista (só texto, comprimido) → os 5 GB grátis da D1 dão para dezenas de milhares. */

const MAX_DADOS = 700000;          // base64 (~512 KB cifrados); D1 aceita até 2 MB por valor
const DIA = 86400000;
const s = (x, n) => (typeof x === 'string' ? x.slice(0, n) : '');
async function sha(t) { const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)); return [...new Uint8Array(d)].map(x => x.toString(16).padStart(2, '0')).join(''); }

let pronto = false;
async function tabelas(env) {
  if (pronto) return;
  await env.DB.batch([
    env.DB.prepare('CREATE TABLE IF NOT EXISTS copia (id TEXT PRIMARY KEY, hash TEXT NOT NULL, v INTEGER NOT NULL, t INTEGER NOT NULL, sz INTEGER, dados TEXT, erros INTEGER DEFAULT 0, bloq INTEGER DEFAULT 0)')]);
  pronto = true;
}

export const rotaCopia = p => p === '/v1/copia/guardar' || p === '/v1/copia/ler' || p === '/v1/copia/apagar';

export async function tratarCopia(req, env, path, json) {
  if (req.method !== 'POST') return json({ erro: 'use POST' }, 405);
  const len = +(req.headers.get('Content-Length') || 0); if (len > MAX_DADOS + 2000) return json({ erro: 'demasiado grande' }, 413);
  let b; try { const txt = await req.text(); if (txt.length > MAX_DADOS + 2000) return json({ erro: 'demasiado grande' }, 413); b = JSON.parse(txt); } catch (e) { return json({ erro: 'JSON inválido' }, 400); }
  const id = s(b && b.id, 40), auth = s(b && b.auth, 80);
  if (!/^[0-9a-f]{32}$/.test(id) || !/^[0-9a-f]{64}$/.test(auth)) return json({ erro: 'código inválido' }, 400);
  await tabelas(env);
  const agora = Date.now(), h = await sha('copia:' + auth);
  const c = await env.DB.prepare('SELECT id, hash, v, t, erros, bloq FROM copia WHERE id=?1').bind(id).first();
  if (c) {
    if (c.bloq > agora) return json({ erro: 'tente mais tarde' }, 429);
    if (c.hash !== h) {
      const e = (c.erros || 0) + 1;
      await env.DB.prepare('UPDATE copia SET erros=?2, bloq=?3 WHERE id=?1').bind(id, e >= 10 ? 0 : e, e >= 10 ? agora + 15 * 60000 : 0).run();
      return json({ erro: 'código errado' }, 403);
    }
    if (c.erros) await env.DB.prepare('UPDATE copia SET erros=0 WHERE id=?1').bind(id).run();
  }

  if (path === '/v1/copia/ler') {
    if (!c) return json({ vazio: true });
    if (Number.isInteger(b.desde) && b.desde === c.v) return json({ v: c.v, igual: true });
    const r = await env.DB.prepare('SELECT v, t, dados FROM copia WHERE id=?1').bind(id).first();
    return json({ v: r.v, t: r.t, dados: r.dados || '' });
  }
  if (path === '/v1/copia/apagar') {
    if (c) await env.DB.prepare('DELETE FROM copia WHERE id=?1').bind(id).run();
    return json({ ok: true });
  }
  // guardar
  const dados = s(b.dados, MAX_DADOS + 1);
  if (!dados || dados.length > MAX_DADOS || !/^[A-Za-z0-9+/=]+$/.test(dados)) return json({ erro: dados.length > MAX_DADOS ? 'demasiado grande' : 'dados inválidos' }, dados.length > MAX_DADOS ? 413 : 400);
  const base = Number.isInteger(b.base) ? b.base : 0;
  if (!c) {
    await env.DB.prepare('INSERT INTO copia(id,hash,v,t,sz,dados) VALUES(?1,?2,1,?3,?4,?5)').bind(id, h, agora, dados.length, dados).run();
    return json({ ok: true, v: 1, t: agora });
  }
  if (base !== c.v) return json({ erro: 'versão antiga', v: c.v }, 409);
  const r = await env.DB.prepare('UPDATE copia SET v=v+1, t=?2, sz=?3, dados=?4 WHERE id=?1 AND v=?5').bind(id, agora, dados.length, dados, c.v).run();
  if (!r.meta || !r.meta.changes) return json({ erro: 'versão antiga', v: c.v + 1 }, 409);
  return json({ ok: true, v: c.v + 1, t: agora });
}

export async function limparCopia(env) {
  await tabelas(env);
  await env.DB.prepare('DELETE FROM copia WHERE t < ?1').bind(Date.now() - 730 * DIA).run();
}
