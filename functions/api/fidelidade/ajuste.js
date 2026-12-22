import { autorizado, json } from "../../../lib/auth.js";
import { bancoFidelidade, buscarCliente, ajustarSelos } from "../../../lib/fidelidade.js";

// Ajuste manual de selos no painel, sempre com motivo registrado.
export async function onRequestPost({ request, env }) {
  if (!await autorizado(request, env)) return json({ erro: "Entre de novo com a senha." }, 401);
  let b;
  try { b = await request.json(); } catch { return json({ erro: "Dados inválidos." }, 400); }
  const delta = Math.round(Number(b && b.delta));
  const motivo = String((b && b.motivo) || "").trim().slice(0, 200);
  if (!isFinite(delta) || delta === 0 || Math.abs(delta) > 20) return json({ erro: "Informe quantos selos dar ou tirar." }, 400);
  if (motivo.length < 3) return json({ erro: "Escreva o motivo do ajuste." }, 400);
  const db = await bancoFidelidade(env);
  const cliente = await buscarCliente(db, (b && (b.q || b.fone || b.codigo)) || "");
  if (!cliente) return json({ erro: "Cliente não encontrado. Confira o telefone ou o código do cartão." }, 404);
  const r = await ajustarSelos(env, cliente, delta, motivo);
  if (r.erro) return json({ erro: r.erro }, 400);
  return json(r);
}
