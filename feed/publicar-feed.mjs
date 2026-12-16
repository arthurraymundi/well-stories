// Robô do feed do Well: publica Reels e carrosséis aprovados de feed/agenda.json.
// Roda no GitHub Actions (.github/workflows/feed.yml). Sem dependências.
// SIMULAR=1 mostra o que faria, sem chamar a API.
import { readFile, writeFile } from "node:fs/promises";
import { checarLegenda, primeiraLinha } from "./legenda.mjs";

const SIMULAR = process.env.SIMULAR === "1";
const TOKEN = process.env.IG_TOKEN;
const HOST = process.env.IG_HOST || "graph.instagram.com";
const VERSAO = process.env.IG_API_VERSION || "v24.0";
const REPO = process.env.GITHUB_REPOSITORY;
const BRANCH = process.env.GITHUB_REF_NAME || "main";
const AGORA = process.env.AGORA ? Date.parse(process.env.AGORA) : Date.now();
const DIR = new URL(".", import.meta.url).pathname;

if (!SIMULAR && (!TOKEN || !REPO)) {
  console.error("Faltam IG_TOKEN ou GITHUB_REPOSITORY.");
  process.exit(1);
}

const ler = async (f, padrao) => { try { return JSON.parse(await readFile(DIR + f, "utf8")); } catch { return padrao; } };
const config = await ler("config.json", {});
const agenda = await ler("agenda.json", []);
const estado = await ler("publicados.json", {});
// Grava o estado a cada passo: se o robô cair no meio, a próxima rodada sabe onde parou.
const salvar = () => writeFile(DIR + "publicados.json", JSON.stringify(estado, null, 2) + "\n");

const api = `https://${HOST}/${VERSAO}`;
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
async function chamar(metodo, caminho, params = {}) {
  if (SIMULAR) { console.log(`  [simulação] ${metodo} ${caminho}`, JSON.stringify(params).slice(0, 160)); return { id: "SIMULADO", status_code: "FINISHED", data: [] }; }
  const corpo = new URLSearchParams({ ...params, access_token: TOKEN });
  const url = `${api}/${caminho}`;
  const resp = metodo === "GET" ? await fetch(`${url}?${corpo}`) : await fetch(url, { method: "POST", body: corpo });
  const json = await resp.json();
  if (json.error) throw Object.assign(new Error(`${caminho}: ${json.error.message}`), { meta: json.error });
  return json;
}
const urlPublica = (arq) => `https://raw.githubusercontent.com/${REPO}/${BRANCH}/feed/${arq}`;

export function horaDoPost(item) {
  const h = item.horario || config.horario_padrao || "19:00";
  return Date.parse(`${item.data}T${h}:00${config.fuso || "-03:00"}`);
}

// Espera o container ficar pronto. Se demorar, devolve null e a próxima rodada continua do mesmo container.
async function aguardar(id, tentativas = 6) {
  for (let i = 0; i < tentativas; i++) {
    const { status_code } = await chamar("GET", id, { fields: "status_code" });
    if (status_code === "FINISHED" || status_code === "PUBLISHED") return status_code;
    if (status_code === "ERROR" || status_code === "EXPIRED") throw new Error(`container ${id}: ${status_code}`);
    await espera(30_000);
  }
  return null;
}

// Trava contra post repetido: procura no perfil um post recente com a mesma legenda.
async function jaNoPerfil(legenda) {
  if (SIMULAR) return null;
  const { data = [] } = await chamar("GET", "me/media", { fields: "id,caption,timestamp,permalink", limit: "15" });
  return data.find((m) => (m.caption || "").trim() === legenda.trim() && AGORA - Date.parse(m.timestamp) < 72 * 3600_000) || null;
}

async function criarContainer(item) {
  if (item.tipo === "REELS") {
    const p = { media_type: "REELS", video_url: urlPublica(item.midia), caption: item.legenda, share_to_feed: "true" };
    if (item.capa) p.cover_url = urlPublica(item.capa);
    return (await chamar("POST", "me/media", p)).id;
  }
  if (item.tipo === "CARROSSEL") {
    const filhos = [];
    for (const img of item.midia) filhos.push((await chamar("POST", "me/media", { image_url: urlPublica(img), is_carousel_item: "true" })).id);
    for (const f of filhos) await aguardar(f);
    return (await chamar("POST", "me/media", { media_type: "CAROUSEL", children: filhos.join(","), caption: item.legenda })).id;
  }
  throw new Error(`tipo desconhecido: ${item.tipo}`);
}

async function publicar(item, reg) {
  // 1) Já saiu? (ex.: a rodada anterior publicou e caiu antes de anotar)
  const existente = await jaNoPerfil(item.legenda);
  if (existente) return Object.assign(reg, { status: "publicado", media_id: existente.id, link: existente.permalink, obs: "encontrado no perfil" });
  // 2) Reaproveita o container da rodada anterior, se ainda estiver valendo.
  if (reg.container) {
    const st = await aguardar(reg.container, 1).catch(() => "INVALIDO");
    if (st === "PUBLISHED") return Object.assign(reg, { status: "verificar", obs: "container já publicado, mas o post não foi achado no perfil" });
    if (st === "INVALIDO") delete reg.container;
  }
  if (!reg.container) { reg.container = await criarContainer(item); await salvar(); }
  const pronto = await aguardar(reg.container);
  if (!pronto) { reg.status = "processando"; return reg; }
  // 3) Publica uma vez só. Se a resposta se perder, a próxima rodada acha o post pelo passo 1.
  reg.status = "publicando"; reg.tentou_em = new Date(AGORA).toISOString(); await salvar();
  const pub = await chamar("POST", "me/media_publish", { creation_id: reg.container });
  Object.assign(reg, { status: "publicado", media_id: pub.id, publicado_em: new Date().toISOString() });
  if (!SIMULAR) {
    const { permalink } = await chamar("GET", pub.id, { fields: "permalink" }).catch(() => ({}));
    if (permalink) reg.link = permalink;
  }
  return reg;
}

const anteriores = (id) => agenda.filter((a) => a.id !== id && estado[a.id]?.status === "publicado").map((a) => primeiraLinha(a.legenda));
let falhou = false;

for (const item of agenda) {
  if (["publicado", "pulado", "verificar"].includes(estado[item.id]?.status)) continue;
  const hora = horaDoPost(item);
  if (hora > AGORA) continue;
  const reg = (estado[item.id] ||= {});
  if (item.aprovado !== true) { if (reg.status !== "aguardando aprovação") { reg.status = "aguardando aprovação"; console.log(`Sem aprovação, não publica: ${item.id}`); } continue; }
  if (AGORA - hora > (config.atraso_maximo_horas ?? 3) * 3600_000 && !reg.container) {
    Object.assign(reg, { status: "pulado", motivo: "atrasado demais" }); console.log(`Pulado (atrasado): ${item.id}`); continue;
  }
  const problemas = checarLegenda(item.legenda, item.formato, anteriores(item.id));
  if (problemas.length) { Object.assign(reg, { status: "bloqueado", problemas }); console.error(`Bloqueado ${item.id}: ${problemas.join("; ")}`); falhou = true; continue; }
  try {
    await publicar(item, reg);
    console.log(`${item.id}: ${reg.status}${reg.link ? " " + reg.link : ""}`);
  } catch (e) {
    reg.erro = e.message; reg.erro_em = new Date().toISOString();
    // Se o erro veio depois do pedido de publicação, não sabemos se saiu: a próxima rodada confere no perfil antes de tentar de novo.
    console.error(`Falhou ${item.id}: ${e.message}`); falhou = true;
  }
  await salvar();
}
await salvar();
if (falhou) process.exit(1);
