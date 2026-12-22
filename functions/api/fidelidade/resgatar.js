import { autorizado, json } from "../../../lib/auth.js";
import { bancoFidelidade, buscarCliente, resgatarPremio } from "../../../lib/fidelidade.js";

// Resgate do prêmio no balcão, pelo painel: busca por telefone ou pelo
// código/QR do cartão do cliente.
export async function onRequestPost({ request, env }) {
  if (!await autorizado(request, env)) return json({ erro: "Entre de novo com a senha." }, 401);
  let b;
  try { b = await request.json(); } catch { return json({ erro: "Dados inválidos." }, 400); }
  const db = await bancoFidelidade(env);
  const cliente = await buscarCliente(db, (b && (b.q || b.fone || b.codigo)) || "");
  if (!cliente) return json({ erro: "Cliente não encontrado. Confira o telefone ou o código do cartão." }, 404);
  const r = await resgatarPremio(env, cliente, "painel");
  if (r.erro) return json({ erro: r.erro }, 400);
  return json(r);
}
