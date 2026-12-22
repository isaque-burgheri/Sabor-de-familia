import { autorizado, json } from "../../lib/auth.js";
import { banco } from "../../lib/pedidos.js";

// Pedidos de um período (pela hora em que foram feitos), para o caixa e o relatório.
export async function onRequestGet({ request, env }) {
  if (!await autorizado(request, env)) return json({ erro: "Entre de novo com a senha." }, 401);
  const u = new URL(request.url);
  const de = Number(u.searchParams.get("de")), ate = Number(u.searchParams.get("ate"));
  if (!de || !ate || ate <= de || ate - de > 400 * 864e5) return json({ erro: "Período inválido." }, 400);
  const db = await banco(env);
  const { results } = await db.prepare(
    "SELECT codigo, origem, status, cliente, modo, pagamento, itens, total, consultar, taxa, km, bairro, fone, criado, atualizado, saiu FROM pedidos WHERE criado >= ? AND criado < ? ORDER BY criado"
  ).bind(de, ate).all();
  return json({ pedidos: results.map((r) => ({ ...r, itens: JSON.parse(r.itens || "[]"), consultar: !!r.consultar })) });
}
