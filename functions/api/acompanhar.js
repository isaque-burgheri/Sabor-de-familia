import { json } from "../../lib/auth.js";
import { banco, chaveValida, codigoValido, lerAjustes } from "../../lib/pedidos.js";
import { previsao, filaCozinha } from "../../lib/operacao.js";

// Público, mas só com o código E a chave secreta do link (#CODIGO.chave).
export async function onRequestGet({ request, env }) {
  const u = new URL(request.url), c = u.searchParams.get("c") || "", k = u.searchParams.get("k") || "";
  if (!codigoValido(c) || !chaveValida(k)) return json({ erro: "Link inválido." }, 404);
  const db = await banco(env);
  const r = await db.prepare("SELECT * FROM pedidos WHERE codigo = ? AND chave = ?").bind(c, k).first();
  if (!r) return json({ erro: "Pedido não encontrado. Confira o link." }, 404);
  const aj = await lerAjustes(env);
  // Previsão: fila na frente dele + deslocamento. Pronto/saiu: só o caminho.
  let prev = null;
  if (!["finalizado", "cancelado"].includes(r.status)) {
    const fila = r.status === "pronto" ? 0 : await filaCozinha(db, r.criado).catch(() => 0);
    prev = previsao(aj.operacao, fila, r.km, r.modo);
    if (r.status === "pronto") prev = { ...prev, preparoMin: 0, totalMin: prev.deslocamentoMin };
  }
  const itens = JSON.parse(r.itens || "[]").map((i) => ({ q: i.q, nome: i.nome, opcao: i.opcao, preco: i.preco, obs: i.obs }));
  return json({
    codigo: r.codigo, status: r.status, modo: r.modo, mesa: r.mesa || "", saiu: r.saiu ? Number(r.saiu) : null,
    cliente: String(r.cliente || "").split(" ")[0], itens, total: r.total, consultar: !!r.consultar, taxa: r.taxa, km: r.km,
    pagamento: r.pagamento, criado: r.criado, atualizado: r.atualizado,
    pix: aj.pix, avaliacao: aj.avaliacao, previsao: prev,
    fidelidade: aj.fidelidade ? { ativo: !!aj.fidelidade.ativo, selos: aj.fidelidade.selos, premio: aj.fidelidade.premio } : null,
    agora: Date.now()
  });
}
