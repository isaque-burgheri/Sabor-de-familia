import { autorizado, json } from "../../lib/auth.js";
import { banco } from "../../lib/pedidos.js";
import { limparMarcas } from "../../lib/cozinha.js";

// Apaga todos os pedidos (para começar do zero depois dos testes).
// Guarda uma cópia no KV por 30 dias, caso tenha sido sem querer.
export async function onRequestPost({ request, env }) {
  if (!await autorizado(request, env)) return json({ erro: "Entre de novo com a senha." }, 401);
  let b = {};
  try { b = await request.json(); } catch (e) {}
  if (b.confirma !== "ZERAR") return json({ erro: "Digite ZERAR para confirmar." }, 400);
  const db = await banco(env);
  const { results } = await db.prepare("SELECT * FROM pedidos").all();
  if (results.length) await env.DADOS.put("pedidos-zerados", JSON.stringify({ quando: Date.now(), pedidos: results }), { expirationTtl: 30 * 864e2 });
  await db.prepare("DELETE FROM pedidos").run();
  await limparMarcas(env, null).catch(() => {});
  return json({ ok: true, apagados: results.length });
}
