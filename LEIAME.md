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

# Robô do Feed (Reels e carrossel)

Fica na pasta `feed/` e roda pelo workflow "Feed do Well", a cada 30 minutos.

- `feed/config.json`: horário padrão (19:00), fuso e os 4 formatos da semana (segunda Reels "Adivinha a caloria", quarta carrossel de 6 telas, quinta Reels do WhatsApp, sábado Reels do Well reagindo). Trocar o horário de todos os posts é só mudar `horario_padrao`.
- `feed/agenda.json`: um item por post, com `id`, `data`, `formato`, `tipo` (`REELS` ou `CARROSSEL`), `midia` (arquivo do vídeo ou lista de imagens 1080x1350), `capa` (opcional), `legenda`, `horario` (opcional, sobrepõe o padrão) e `aprovado`.
- **Só publica com `"aprovado": true`.** Sem isso, o post fica "aguardando aprovação".
- Antes de publicar, confere a legenda: primeira linha com até 60 caracteres, até 60 palavras, 1 a 3 emojis, 3 hashtags, a ação do formato, sem link, sem antes e depois, promessa de peso ou culpa, caloria sempre como estimativa e primeira linha sem repetir. Se algo falhar, o post fica "bloqueado" e o GitHub avisa por e-mail.
- **Trava contra post repetido:** anota cada passo em `feed/publicados.json`, reaproveita o mesmo container se a rodada anterior caiu, e antes de publicar procura no perfil um post com a mesma legenda.
- Post atrasado mais de 3 horas é pulado (`atraso_maximo_horas`).
- Teste sem publicar: `SIMULAR=1 AGORA=2026-12-21T19:05:00-03:00 node feed/publicar-feed.mjs`.

## Métricas (Etapa 3)

`metricas/coletar.mjs` roda de hora em hora (`.github/workflows/metricas.yml`):
- **Stories:** entre 12h e 24h no ar, guarda alcance, views, respostas, compartilhamentos e navegação (a Meta apaga depois de 24h).
- **Feed:** guarda os números com 1 dia e com 7 dias: alcance, views, curtidas, comentários, salvamentos, compartilhamentos e, nos Reels, tempo médio assistido.
- Resultado em `metricas/metricas.json` e `metricas/metricas.csv` (abre no Excel/Sheets).
