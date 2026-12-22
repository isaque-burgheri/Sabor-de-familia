// Login simples: a senha fica no segredo SENHA do Cloudflare.
// O token é "validade.assinatura", assinado com a própria senha.
const enc = new TextEncoder();

async function assinar(texto, senha) {
  const chave = await crypto.subtle.importKey("raw", enc.encode(senha), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", chave, enc.encode(texto));
  return btoa(String.fromCharCode(...new Uint8Array(sig))).replace(/[+/=]/g, "");
}

export async function criarToken(env) {
  const validade = String(Date.now() + 30 * 24 * 3600 * 1000);
  return validade + "." + await assinar(validade, env.SENHA);
}

export async function autorizado(request, env) {
  if (!env.SENHA) return false;
  const t = (request.headers.get("Authorization") || "").replace(/^Bearer /, "");
  const [validade, sig] = t.split(".");
  if (!/^\d+$/.test(validade || "") || !sig || Number(validade) < Date.now()) return false;
  return sig === await assinar(validade, env.SENHA);
}

// Acesso do motoboy: link próprio, que só vê e muda entregas. Trocar a chave derruba os links antigos.
let chaveCache = null;
async function chaveMotoboy(env, trocar) {
  if (trocar) {
    const c = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(12)))).replace(/[+/=]/g, "");
    await env.DADOS.put("motoboy-chave", c);
    chaveCache = { c, t: Date.now() };
    return c;
  }
  if (chaveCache && Date.now() - chaveCache.t < 60e3) return chaveCache.c;
  let c = await env.DADOS.get("motoboy-chave");
  if (!c) return chaveMotoboy(env, true);
  chaveCache = { c, t: Date.now() };
  return c;
}

export async function criarTokenMotoboy(env, trocar) {
  const validade = String(Date.now() + 180 * 24 * 3600 * 1000);
  const chave = await chaveMotoboy(env, trocar);
  return "m" + validade + "." + await assinar("motoboy:" + validade + ":" + chave, env.SENHA);
}

// "painel" (senha do painel), "motoboy" (link do motoboy) ou "" (sem acesso).
export async function acessoEntregas(request, env) {
  if (await autorizado(request, env)) return "painel";
  if (!env.SENHA) return "";
  const t = (request.headers.get("Authorization") || "").replace(/^Bearer /, "");
  const m = /^m(\d+)\.(.+)$/.exec(t);
  if (!m || Number(m[1]) < Date.now()) return "";
  const chave = await chaveMotoboy(env, false);
  return m[2] === await assinar("motoboy:" + m[1] + ":" + chave, env.SENHA) ? "motoboy" : "";
}

export function json(dados, status = 200) {
  return new Response(JSON.stringify(dados), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
}
