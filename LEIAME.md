# Robô de Stories do Well

Publica sozinho no Instagram (@wellnozap) os Stories listados em `agenda.json`, no horário marcado. Roda de graça no GitHub Actions.

## Como funciona
- `stories/`: as imagens (JPEG 1080x1920) ou vídeos (MP4) dos Stories.
- `agenda.json`: qual arquivo sai e quando (horário de Brasília, `-03:00`).
- A cada 30 minutos o GitHub roda `publicar.mjs`, que publica o que já chegou na hora e anota em `publicados.json`.
- Story atrasado mais de 6 horas é pulado.

## Configuração (uma vez só)
1. Criar um repositório **público** no GitHub com esta pasta inteira (precisa ser público pra Meta conseguir baixar as imagens).
2. Em Settings > Secrets and variables > Actions, criar os segredos:
   - `IG_TOKEN`: token gerado no painel do app da Meta (API setup with Instagram login).
   - `IG_USER_ID`: o ID da conta @wellnozap que aparece do lado do token.
3. Em Actions, rodar "Stories do Well" com o botão "Run workflow" pra testar.

O token do Instagram vale 60 dias. Antes de vencer, é só gerar outro no painel e trocar o segredo `IG_TOKEN`.

## Limites
Enquete, caixinha de perguntas e adesivo de link não entram pela API. Esses continuam manuais.
