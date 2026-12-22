import { autorizado, json } from "../../lib/auth.js";

export async function onRequestGet({ env }) {
  const dados = await env.DADOS.get("cardapio");
  if (!dados) return json(null, 404);
  return new Response(dados, { headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
}

export async function onRequestPut({ request, env }) {
  if (!(await autorizado(request, env))) return json({ erro: "Entre de novo com a senha." }, 401);
  let dados;
  try { dados = await request.json(); } catch (e) { return json({ erro: "Dados inválidos." }, 400); }
  if (!dados || !Array.isArray(dados.categorias)) return json({ erro: "Dados inválidos." }, 400);
  const texto = JSON.stringify(dados);
  if (texto.length > 500000) return json({ erro: "Cardápio grande demais." }, 400);
  // Guarda a versão anterior, para poder desfazer.
  const antes = await env.DADOS.get("cardapio");
  if (antes) await env.DADOS.put("cardapio-anterior", antes);
  await env.DADOS.put("cardapio", texto);
  return json({ ok: true });
}
