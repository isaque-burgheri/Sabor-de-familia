import { json } from "../../../lib/auth.js";
import { foneDe, resumoIp } from "../../../lib/pedidos.js";
import { bancoFidelidade, lerRegra, clientePorFone, codigoClienteNovo, chaveCartaoNova } from "../../../lib/fidelidade.js";

// Cadastro público do cartão fidelidade. A chave do cartão só sai daqui na
// criação: quem já participa não recebe chave nem saldo digitando o telefone
// (o link fica guardado no navegador; o balcão reemite pelo painel).
export async function onRequestPost({ request, env }) {
  let b;
  try { b = await request.json(); } catch { return json({ erro: "Dados inválidos." }, 400); }
  const regra = await lerRegra(env);
  if (!regra.ativo || !regra.premio) return json({ erro: "O cartão fidelidade ainda não está valendo. Volte em breve!", inativo: true }, 403);
  const nome = String((b && b.nome) || "").trim().slice(0, 60);
  const fone = foneDe(b && b.telefone);
  if (nome.length < 2) return json({ erro: "Informe o seu nome." }, 400);
  if (fone.length < 10 || fone.length > 11) return json({ erro: "Informe um telefone com DDD." }, 400);
  if (!b || b.aceite !== true) return json({ erro: "Para participar, aceite as regras do cartão." }, 400);

  const db = await bancoFidelidade(env);
  const ip = await resumoIp(request.headers.get("CF-Connecting-IP") || "local");
  const recentes = await db.prepare("SELECT COUNT(*) AS n FROM fidelidade_clientes WHERE ip = ? AND criado > ?")
    .bind(ip, Date.now() - 10 * 60e3).first("n");
  if (recentes >= 8) return json({ erro: "Muitos cadastros seguidos. Tente de novo daqui a pouco." }, 429);

  const existente = await clientePorFone(db, fone);
  if (existente) {
    if (existente.saiu_em) {
      await db.prepare("UPDATE fidelidade_clientes SET nome = ?, aceite_em = ?, saiu_em = NULL, atualizado = ? WHERE fone = ?")
        .bind(nome, Date.now(), Date.now(), fone).run();
      return json({ jaParticipa: true, reativado: true });
    }
    return json({ jaParticipa: true });
  }

  const agora = Date.now();
  for (let t = 0; t < 5; t++) {
    const codigo = codigoClienteNovo(), chave = chaveCartaoNova();
    try {
      await db.prepare(
        "INSERT INTO fidelidade_clientes (fone, nome, codigo, chave, aceite_em, saiu_em, ip, criado, atualizado) VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?)"
      ).bind(fone, nome, codigo, chave, agora, ip, agora, agora).run();
      return json({ ok: true, codigo, chave, nome });
    } catch (e) {
      if (!/UNIQUE/i.test(String(e && e.message))) throw e;
      // Corrida com outro cadastro do mesmo telefone: trata como já participa.
      if (await clientePorFone(db, fone)) return json({ jaParticipa: true });
    }
  }
  return json({ erro: "Tente de novo." }, 500);
}
