// Regras da legenda do feed do Well. Usado pelo robô (antes de publicar) e pela prévia.

const ACAO = {
  adivinha: { nome: "comentar", teste: /coment/i },
  carrossel: { nome: "salvar", teste: /salv/i },
  whatsapp: { nome: "link na bio", teste: /link na bio/i },
  reacao: { nome: "marcar alguém", teste: /marc/i },
  promo: { nome: "link na bio", teste: /link na bio/i },
};
const PROIBIDO = [
  [/antes e depois/i, "antes e depois"],
  [/emagre|perde[ru]? peso|perca \d|\d+\s?kg/i, "promessa de peso"],
  [/culpa/i, "culpa"],
];
const EMOJI = /\p{Extended_Pictographic}/gu;

export const primeiraLinha = (t) => t.split("\n")[0].trim();

export function checarLegenda(texto, formato, primeirasAnteriores = []) {
  const p = [];
  const l1 = primeiraLinha(texto);
  if (!l1) p.push("primeira linha vazia");
  if ([...l1].length > 60) p.push(`primeira linha com ${[...l1].length} caracteres (máx. 60)`);
  const tags = texto.match(/#[\p{L}\p{N}_]+/gu) || [];
  if (tags.length !== 3) p.push(`${tags.length} hashtags (precisa de 3)`);
  const palavras = texto.replace(/#[\p{L}\p{N}_]+/gu, "").match(/[\p{L}\p{N}~≈%$,.-]+/gu) || [];
  if (palavras.length > 60) p.push(`${palavras.length} palavras (máx. 60)`);
  const emojis = (texto.match(EMOJI) || []).length;
  if (emojis < 1 || emojis > 3) p.push(`${emojis} emojis (de 1 a 3)`);
  if (/https?:\/\/|www\.|\.com\b|\.br\b/i.test(texto)) p.push("tem link na legenda (use \"link na bio\")");
  const acao = ACAO[formato];
  if (acao && !acao.teste.test(texto)) p.push(`falta a ação principal: ${acao.nome}`);
  if (!["whatsapp", "promo"].includes(formato) && /link na bio|assin|R\$/i.test(texto)) p.push("venda direta só no post de demonstração (quinta) ou de promoção");
  for (const [re, nome] of PROIBIDO) if (re.test(texto)) p.push(`proibido: ${nome}`);
  if (/\d+\s*(kcal|calorias)/i.test(texto) && !/~|≈|cerca de|aprox|estimativa|estimad/i.test(texto))
    p.push("caloria sem marcar como estimativa");
  if (formato === "adivinha" && /\d+\s*(kcal|calorias)/i.test(texto)) p.push("a legenda entrega a resposta do desafio");
  const norm = (s) => s.toLowerCase().replace(EMOJI, "").replace(/\s+/g, " ").trim();
  if (primeirasAnteriores.some((a) => norm(a) === norm(l1))) p.push("primeira linha repetida de outro post");
  return p;
}
