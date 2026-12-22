import { autorizado, criarTokenMotoboy, json } from "../../../lib/auth.js";

// Painel gera o link do motoboy. { trocar: true } invalida os links já enviados.
export async function onRequestPost({ request, env }) {
  if (!await autorizado(request, env)) return json({ erro: "Entre de novo com a senha." }, 401);
  let b = {};
  try { b = await request.json(); } catch (e) {}
  return json({ token: await criarTokenMotoboy(env, !!b.trocar) });
}
