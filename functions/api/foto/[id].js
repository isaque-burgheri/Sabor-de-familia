export async function onRequestGet({ params, env }) {
  const { value, metadata } = await env.DADOS.getWithMetadata("foto:" + params.id, { type: "arrayBuffer" });
  if (!value) return new Response("Foto não encontrada", { status: 404 });
  return new Response(value, { headers: { "Content-Type": (metadata && metadata.tipo) || "image/jpeg", "Cache-Control": "public, max-age=31536000, immutable" } });
}
