// Robô de Stories do Well: publica no Instagram os Stories cuja hora já chegou.
// Roda no GitHub Actions (ver .github/workflows/stories.yml). Sem dependências.
import { readFile, writeFile } from "node:fs/promises";

const TOKEN = process.env.IG_TOKEN;        // token com instagram_business_content_publish
const IG_ID = process.env.IG_USER_ID;      // id da conta @wellnozap
const HOST = process.env.IG_HOST || "graph.instagram.com"; // ou graph.facebook.com (token de System User)
const VERSAO = process.env.IG_API_VERSION || "v24.0";
const REPO = process.env.GITHUB_REPOSITORY; // dono/repo, preenchido pelo GitHub
const BRANCH = process.env.GITHUB_REF_NAME || "main";
const ATRASO_MAX_H = 6; // Story atrasado mais que isso é pulado, pra não sair fora de contexto

if (!TOKEN || !IG_ID || !REPO) {
  console.error("Faltam IG_TOKEN, IG_USER_ID ou GITHUB_REPOSITORY.");
  process.exit(1);
}

const api = `https://${HOST}/${VERSAO}`;
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

async function chamar(metodo, caminho, params = {}) {
  const url = new URL(`${api}/${caminho}`);
  const corpo = new URLSearchParams({ ...params, access_token: TOKEN });
  const resp = metodo === "GET"
    ? await fetch(`${url}?${corpo}`)
    : await fetch(url, { method: "POST", body: corpo });
  const json = await resp.json();
  if (json.error) throw new Error(`${caminho}: ${json.error.message}`);
  return json;
}

async function publicarStory(arquivo) {
  const urlPublica = `https://raw.githubusercontent.com/${REPO}/${BRANCH}/${arquivo}`;
  const ehVideo = /\.(mp4|mov)$/i.test(arquivo);
  const container = await chamar("POST", `${IG_ID}/media`, {
    media_type: "STORIES",
    [ehVideo ? "video_url" : "image_url"]: urlPublica,
  });
  // A Meta baixa e processa a mídia; vídeo pode levar alguns minutos.
  for (let i = 0; i < 10; i++) {
    const { status_code } = await chamar("GET", container.id, { fields: "status_code" });
    if (status_code === "FINISHED") break;
    if (status_code === "ERROR" || status_code === "EXPIRED") throw new Error(`mídia ${status_code}`);
    await espera(30_000);
  }
  const pub = await chamar("POST", `${IG_ID}/media_publish`, { creation_id: container.id });
  return pub.id;
}

const agenda = JSON.parse(await readFile("agenda.json", "utf8"));
let feitos = {};
try { feitos = JSON.parse(await readFile("publicados.json", "utf8")); } catch {}

const agora = Date.now();
let falhou = false;
for (const item of agenda) {
  if (feitos[item.arquivo]) continue;
  const hora = Date.parse(item.quando);
  if (hora > agora) continue;
  if (agora - hora > ATRASO_MAX_H * 3600_000) {
    feitos[item.arquivo] = { pulado: true, motivo: "atrasado demais", em: new Date().toISOString() };
    console.log(`Pulado (atrasado): ${item.arquivo}`);
    continue;
  }
  try {
    const id = await publicarStory(item.arquivo);
    feitos[item.arquivo] = { id, em: new Date().toISOString() };
    console.log(`Publicado: ${item.arquivo} -> ${id}`);
  } catch (e) {
    falhou = true;
    console.error(`Falhou: ${item.arquivo}: ${e.message}`);
  }
}

await writeFile("publicados.json", JSON.stringify(feitos, null, 2) + "\n");
if (falhou) process.exit(1); // o GitHub manda e-mail avisando da falha
