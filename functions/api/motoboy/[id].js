import { acessoEntregas, json } from "../../../lib/auth.js";
import { banco } from "../../../lib/pedidos.js";

// O motoboy só mexe no fim do caminho: saiu, entregue ou desfazer o último passo.
const ACOES = {
  saiu: { set: "saiu = :agora", onde: "status = 'pronto' AND saiu IS NULL" },
  entregue: { set: "status = 'finalizado', saiu = COALESCE(saiu, :agora)", onde: "status = 'pronto'" },
  // Entregue → em rota; em rota → pronto (esperando retirada). Só vale para o que mudou há pouco.
  voltar: {
    set: "status = 'pronto', saiu = CASE WHEN status = 'finalizado' THEN saiu ELSE NULL END",
    onde: "saiu IS NOT NULL AND (status = 'pronto' OR (status = 'finalizado' AND atualizado > :agora - 1800000))"
  }
};

export async function onRequestPatch({ request, env, params }) {
  if (!await acessoEntregas(request, env)) return json({ erro: "Acesso expirado. Peça um link novo ao restaurante." }, 401);
  let b = {};
  try { b = await request.json(); } catch (e) {}
  const a = ACOES[b.acao];
  if (!a) return json({ erro: "Ação inválida." }, 400);
  const agora = Date.now(), db = await banco(env);
  const sql = `UPDATE pedidos SET ${a.set}, atualizado = :agora WHERE id = :id AND modo = 'Entrega' AND ${a.onde} RETURNING id, status, saiu, atualizado`
    .replace(/:agora/g, "?1").replace(/:id/g, "?2");
  const r = await db.prepare(sql).bind(agora, Number(params.id)).first();
  if (!r) return json({ erro: "Esse pedido mudou de etapa. A tela vai atualizar." }, 409);
  return json({ pedido: { ...r, saiu: r.saiu ? Number(r.saiu) : null } });
}
