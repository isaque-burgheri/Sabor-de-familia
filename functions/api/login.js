import { criarToken, json } from "../../lib/auth.js";

export async function onRequestPost({ request, env }) {
  if (!env.SENHA) return json({ erro: "Senha do painel ainda não foi configurada." }, 500);
  let senha = "";
  try { senha = (await request.json()).senha || ""; } catch (e) {}
  // Pequena espera para dificultar tentativas em sequência.
  await new Promise((r) => setTimeout(r, 400));
  if (senha !== env.SENHA) return json({ erro: "Senha incorreta." }, 401);
  return json({ token: await criarToken(env) });
}
