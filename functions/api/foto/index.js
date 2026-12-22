import { autorizado, json } from "../../../lib/auth.js";

// Recebe a foto já reduzida pelo navegador e guarda no KV.
export async function onRequestPost({ request, env }) {
  if (!(await autorizado(request, env))) return json({ erro: "Entre de novo com a senha." }, 401);
  const tipo = request.headers.get("Content-Type") || "";
  if (!/^image\/(jpeg|webp|png)$/.test(tipo)) return json({ erro: "Envie uma imagem." }, 400);
  const corpo = await request.arrayBuffer();
  if (corpo.byteLength > 3 * 1024 * 1024) return json({ erro: "Foto grande demais." }, 400);
  const id = crypto.randomUUID().slice(0, 12);
  await env.DADOS.put("foto:" + id, corpo, { metadata: { tipo } });
  return json({ url: "/api/foto/" + id });
}
