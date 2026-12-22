# Ao replicar para outro restaurante, troque o --project-name abaixo.
# Define a senha do painel do cardapio (segredo SENHA no Cloudflare).
$s = Read-Host "Digite a senha do painel" -AsSecureString
$p = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s))
if (-not $p) { Write-Host "Nenhuma senha digitada."; exit 1 }
$p | npx wrangler pages secret put SENHA --project-name sabor-de-familia
Write-Host ""
Write-Host "Pronto. Pode avisar o Claude."
