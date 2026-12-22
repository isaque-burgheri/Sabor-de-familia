import { autorizado, json } from "../../lib/auth.js";
import { banco, foneDe } from "../../lib/pedidos.js";

// Cliente que volta: procura pedidos anteriores pelo telefone (os próprios pedidos são o cadastro).
export async function onRequestGet({ request, env }) {
  if (!await autorizado(request, env)) return json({ erro: "Entre de novo com a senha." }, 401);
  const fone = foneDe(new URL(request.url).searchParams.get("fone"));
  if (fone.length < 10) return json({ cliente: null });
  const db = await banco(env);
  const r = await db.prepare(`SELECT COUNT(*) AS pedidos, COALESCE(SUM(total),0) AS gasto, MAX(criado) AS ultimo FROM pedidos WHERE fone = ? AND status != 'cancelado'`).bind(fone).first();
  if (!r || !r.pedidos) return json({ cliente: null });
  const u = await db.prepare(`SELECT cliente, endereco, bairro FROM pedidos WHERE fone = ? AND status != 'cancelado' ORDER BY criado DESC LIMIT 1`).bind(fone).first();
  const e = await db.prepare(`SELECT endereco FROM pedidos WHERE fone = ? AND status != 'cancelado' AND modo = 'Entrega' AND endereco != '' ORDER BY criado DESC LIMIT 1`).bind(fone).first();
  return json({ cliente: { nome: u.cliente || "", endereco: e ? e.endereco : "", pedidos: r.pedidos, gasto: Math.round(r.gasto * 100) / 100, ultimo: r.ultimo } });
}
