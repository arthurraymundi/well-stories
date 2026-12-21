// Coleta de métricas do Well (Etapa 3). Roda no GitHub Actions (.github/workflows/metricas.yml).
// Stories: guarda os números enquanto o story ainda está no ar (a Meta apaga depois de 24h).
// Feed: guarda uma foto dos números com 1 dia e outra com 7 dias de publicado.
// Sem dependências. SIMULAR=1 mostra o que faria, sem chamar a API.
import { readFile, writeFile } from "node:fs/promises";

const SIMULAR = process.env.SIMULAR === "1";
const TOKEN = process.env.IG_TOKEN;
const HOST = process.env.IG_HOST || "graph.instagram.com";
const VERSAO = process.env.IG_API_VERSION || "v24.0";
const AGORA = process.env.AGORA ? Date.parse(process.env.AGORA) : Date.now();
const RAIZ = new URL("..", import.meta.url).pathname;
const H = 3600_000;

if (!SIMULAR && !TOKEN) { console.error("Falta IG_TOKEN."); process.exit(1); }

const ler = async (f, padrao) => { try { return JSON.parse(await readFile(RAIZ + f, "utf8")); } catch { return padrao; } };
const stories = await ler("publicados.json", {});
const feed = await ler("feed/publicados.json", {});
const agendaFeed = await ler("feed/agenda.json", []);
const base = await ler("metricas/metricas.json", { stories: {}, feed: {} });

const api = `https://${HOST}/${VERSAO}`;
async function insights(id, metricas) {
  if (SIMULAR) { console.log(`  [simulação] ${id} ${metricas.join(",")}`); return {}; }
  const pedir = async (lista) => {
    const q = new URLSearchParams({ metric: lista.join(","), access_token: TOKEN });
    const json = await (await fetch(`${api}/${id}/insights?${q}`)).json();
    if (json.error) throw new Error(json.error.message);
    return Object.fromEntries((json.data || []).map((m) => [m.name, m.values?.[0]?.value ?? m.total_value?.value ?? null]));
  };
  try { return await pedir(metricas); }
  catch {
    // Se uma métrica não vale para esse tipo de mídia, a Meta recusa o pacote todo: pede uma por uma.
    const saida = {};
    for (const m of metricas) { try { Object.assign(saida, await pedir([m])); } catch (e) { saida[m] = null; } }
    return saida;
  }
}

const M_STORY = ["reach", "views", "replies", "shares", "navigation", "total_interactions"];
const M_FEED = ["reach", "views", "likes", "comments", "saved", "shares", "total_interactions"];
const M_REELS = [...M_FEED, "ig_reels_avg_watch_time", "ig_reels_video_view_total_time"];

let mudou = false;

// Stories: a partir de 12h no ar, atualiza a cada rodada até 24h. Fica o número mais perto das 24h.
for (const [arquivo, s] of Object.entries(stories)) {
  if (!s.id || !s.em) continue;
  const idade = (AGORA - Date.parse(s.em)) / H;
  if (idade < 12 || idade >= 23.9) continue;
  const numeros = await insights(s.id, M_STORY);
  base.stories[arquivo] = { id: s.id, publicado_em: s.em, coletado_em: new Date(AGORA).toISOString(), horas_no_ar: +idade.toFixed(1), ...numeros };
  console.log(`Story ${arquivo} (${idade.toFixed(1)}h):`, JSON.stringify(numeros));
  mudou = true;
}

// Feed: foto com 1 dia (24h a 72h) e com 7 dias (7 a 10 dias).
const JANELAS = [["dia_1", 24, 72], ["dia_7", 168, 240]];
for (const [chave, p] of Object.entries(feed)) {
  if (p.status !== "publicado" || !p.media_id) continue;
  const item = agendaFeed.find((a) => a.id === chave) || {};
  const reels = (item.tipo || "").toUpperCase() === "REELS" || /reel/.test(p.link || "");
  const reg = (base.feed[chave] ||= { media_id: p.media_id, link: p.link, publicado_em: p.publicado_em, tipo: reels ? "REELS" : (item.tipo || "?") });
  const idade = (AGORA - Date.parse(p.publicado_em)) / H;
  for (const [janela, de, ate] of JANELAS) {
    if (reg[janela] || idade < de || idade >= ate) continue;
    const numeros = await insights(p.media_id, reels ? M_REELS : M_FEED);
    if (numeros.ig_reels_avg_watch_time != null) numeros.tempo_medio_assistido_s = +(numeros.ig_reels_avg_watch_time / 1000).toFixed(1);
    reg[janela] = { coletado_em: new Date(AGORA).toISOString(), ...numeros };
    console.log(`Feed ${chave} ${janela}:`, JSON.stringify(numeros));
    mudou = true;
  }
}

if (!mudou) { console.log("Nada para coletar agora."); process.exit(0); }
if (SIMULAR) process.exit(0);
await writeFile(RAIZ + "metricas/metricas.json", JSON.stringify(base, null, 2) + "\n");

// Planilha simples para abrir no Excel/Sheets.
const linhas = [["tipo", "post", "janela", "publicado_em", "alcance", "views", "curtidas", "comentarios", "salvamentos", "compartilhamentos", "respostas", "tempo_medio_assistido_s", "link"]];
for (const [k, r] of Object.entries(base.feed))
  for (const j of ["dia_1", "dia_7"]) if (r[j]) { const n = r[j];
    linhas.push([r.tipo, k, j, r.publicado_em, n.reach, n.views, n.likes, n.comments, n.saved, n.shares, "", n.tempo_medio_assistido_s ?? "", r.link]); }
for (const [k, s] of Object.entries(base.stories))
  linhas.push(["STORY", k, `${s.horas_no_ar}h`, s.publicado_em, s.reach, s.views, "", "", "", s.shares, s.replies, "", ""]);
await writeFile(RAIZ + "metricas/metricas.csv", linhas.map((l) => l.map((v) => (v ?? "")).join(";")).join("\n") + "\n");
console.log("Métricas salvas.");
