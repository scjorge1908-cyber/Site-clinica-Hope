/**
 * Pré-renderização para SEO e IAs (Google, ChatGPT, Claude, Perplexity, Gemini).
 *
 * Roda DEPOIS do `vite build` (no GitHub Actions). Busca os dados públicos do
 * Firestore (especialistas, abordagens, convênios, artigos, textos da home) e
 * grava páginas HTML com o conteúdo já escrito, para robôs que não executam
 * JavaScript. Para o visitante nada muda: o React carrega e substitui esse
 * conteúdo pelos dados ao vivo do Firebase.
 *
 * Gera em dist/:
 *   index.html, especialistas.html, abordagens.html, psicoeducacao.html,
 *   <slug-do-especialista>.html, artigos/<slug-do-artigo>.html, sitemap.xml, llms.txt
 *
 * Se o Firebase não responder, o script avisa e NÃO quebra o deploy
 * (o site continua funcionando como antes, com os arquivos estáticos de public/).
 *
 * Teste local sem internet: PRERENDER_MOCK=caminho/dados.json node scripts/prerender.mjs
 */
import fs from 'node:fs/promises';
import path from 'node:path';

const ROOT = process.cwd();
const DIST = path.join(ROOT, 'dist');
const SITE = 'https://clinicahopebrasil.com.br';

// ── Dados fixos da clínica (fonte: informados pela administração) ─────────────
const CLINIC = {
  name: 'Clínica Hope',
  legalName: 'Hope Clínica Multidisciplinar LTDA',
  phoneDisplay: '(48) 9 9126-6921',
  phoneIntl: '+55-48-99126-6921',
  whatsappUrl: 'https://wa.me/5548991266921?text=' + encodeURIComponent('Olá, estou vindo pelo site da Hope clinicahopebrasil.com.br e gostaria de agendar uma consulta'),
  telegramUrl: 'https://t.me/+5548991266921?text=' + encodeURIComponent('Olá, estou vindo pelo site da Hope clinicahopebrasil.com.br e gostaria de agendar uma consulta'),
  street: 'Rua Najla Carone Guedert, 1080 - City Office Square',
  district: 'Pagani',
  city: 'Palhoça',
  state: 'SC',
  cep: '88132-150',
  mapUrl: 'https://share.google/H7jE0WoO7hD0aYzQ2',
  hoursText: 'Segunda a sexta, das 7h às 22h. Sábado, das 7h às 14h.',
  audienceText: 'Crianças a partir de 3 anos, adolescentes e adultos (até 85 anos).',
  heroTitle: 'Clínica de Psicologia em Palhoça',
  heroText: 'Oferecemos um espaço seguro e acolhedor para o seu desenvolvimento emocional em Palhoça. Um convite ao reencontro com sua essência.',
};
const FULL_ADDRESS = `${CLINIC.street}, ${CLINIC.district}, ${CLINIC.city} - ${CLINIC.state}, CEP ${CLINIC.cep}`;
const DESLIGADAS = new Set([]); // ex.: 'nome-do-link'. Amanda Lobo continua atendendo (Jorge, 22/10/2026).
const RESERVED = new Set(['index', 'especialistas', 'corpoclinico', 'sublocacao', 'administracao', 'admin', 'login', 'seo', 'abordagens', 'psicoeducacao', 'agendamento', 'home', '404', 'assets', 'sitemap', 'robots', 'llms', 'artigos', 'validar', 'privacidade', 'exclusao-de-dados', 'convenios', 'contato', 'dados-site']);
// Cadastros de teste (nome ainda "Novo Especialista") não viram página nem entram no mapa do site (Jorge, 19/11/2026).
// Atenção: o link /novo-especialista hoje é da Aline Cristina de Carvalho Gazal (cadastro real); por isso o filtro é pelo NOME.
const isPlaceholder = (s) => /^novo\s+especialista$/i.test(String(s.name || '').trim());
// Link principal (SEO) quando o link cadastrado não combina com o nome. O link antigo continua funcionando e aponta para o novo (canonical).
// /aline-gazal é o link curto da Aline, que o site (React) já reconhece. Para trocar no cadastro, basta tirar daqui.
const LINK_PRINCIPAL = new Map([['novo-especialista', 'aline-gazal']]);
// Título de cada artigo no Google e na aba do navegador (até 60 caracteres). O título dentro da página (H1) continua o do cadastro.
const TITULOS_SEO_ARTIGOS = new Map([
  ['ansiedade', 'Ansiedade: sinais, causas e quando buscar ajuda'],
  ['autocobranca-excessiva', 'Autocobrança excessiva: quando a perfeição adoece'],
  ['burnout', 'Burnout: sinais, causas e como se cuidar'],
  ['como-impor-limites-sem-culpa', 'Como impor limites sem culpa: dicas da psicologia'],
  ['depressao', 'Depressão: sinais, causas e quando buscar ajuda'],
  ['drogas', 'Drogas: impactos do uso de substâncias na saúde mental'],
  ['luto', 'Luto: como lidar com a perda e quando buscar apoio'],
  ['maternidade-e-saude-mental', 'Maternidade e saúde mental: cuidar de quem cuida'],
  ['o-peso-da-autocritica-excessiva', 'Autocrítica excessiva: quando cobrar-se demais faz mal'],
  ['procrastinacao', 'Procrastinação: por que acontece e como lidar'],
  ['relacionamentos-abusivos', 'Relacionamento abusivo: como reconhecer os sinais'],
  ['sobrecarga-mental-feminina', 'Sobrecarga mental feminina: sinais e como aliviar'],
  ['tdah', 'TDAH: o que é, sinais e impactos no dia a dia'],
  ['tod-transtorno-opositivo-desafiador', 'TOD: sinais do Transtorno Opositivo Desafiador'],
  ['vicio-em-jogos-de-aposta', 'Vício em apostas: sinais e quando buscar ajuda'],
]);
// Tags que ficaram com o texto padrão do formulário ("Tag") não são áreas de atuação de verdade.
const realTags = (s) => (s.tags || []).filter((t) => t && String(t).trim() && String(t).trim().toLowerCase() !== 'tag');
// Autora padrão dos artigos de psicoeducação: todos os atuais foram escritos pela Beatriz (Jorge, 19/11/2026).
// Para mudar a autora de um artigo, preencha o campo authorSlug do artigo com o link (slug) da profissional.
const AUTOR_PADRAO_SLUG = 'beatriz-santiago';
// Assinatura completa da autora padrão no fim de cada artigo (Jorge, 24/11/2026).
const AUTORA_PADRAO_ASSINATURA = { nome: 'Beatriz Figueiredo de Lima Santiago', crp: 'CRP 12/08781' };
// Profissionais homens (para o título "Psicólogo"); as demais são tratadas como "Psicóloga".
const MASCULINOS = new Set(['luciano-jorge-fernandes-moura', 'edson-mendonca-de-oliveira']);
// Link de cada artigo: /artigos/<titulo-sem-acento>. A mesma regra está em src/App.tsx (slugArtigo).
const slugArtigo = (title) => String(title || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

// ── Firestore REST (somente leitura pública) ─────────────────────────────────
function decodeValue(v) {
  if (!v || typeof v !== 'object') return null;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('booleanValue' in v) return v.booleanValue;
  if ('timestampValue' in v) return v.timestampValue;
  if ('nullValue' in v) return null;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(decodeValue);
  if ('mapValue' in v) return decodeFields(v.mapValue.fields || {});
  return null;
}
function decodeFields(fields) {
  const out = {};
  for (const [k, v] of Object.entries(fields || {})) out[k] = decodeValue(v);
  return out;
}

// Lista de psicólogas publicada pelo HopeCore — fonte única desde 17/12/2026 (decisão do Jorge).
// Contrato: hope-core/docs/site/ESPECIALISTAS-DO-HOPECORE.md
const HOPECORE_ESPECIALISTAS_URL = 'https://www.hopecore.com.br/api/site/especialistas';

/** Lê as psicólogas do HopeCore. Devolve `null` quando não dá para ler, para continuar valendo o cadastro antigo. */
async function loadEspecialistasHopeCore() {
  try {
    const res = await fetch(HOPECORE_ESPECIALISTAS_URL, { headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
    const corpo = await res.json();
    const lista = Array.isArray(corpo && corpo.especialistas) ? corpo.especialistas.filter((e) => e && e.id && e.name) : [];
    if (!lista.length) throw new Error('resposta sem especialistas');
    console.log(`[prerender] ${lista.length} psicólogas lidas do HopeCore.`);
    return lista;
  } catch (e) {
    console.warn(`[prerender] Aviso: não foi possível ler as psicólogas do HopeCore (${e.message}); usando o cadastro antigo do Firestore.`);
    if (process.env.GITHUB_ACTIONS) console.log(`::warning title=Prerender especialistas HopeCore::${e.message}`);
    return null;
  }
}

async function loadFromFirestore() {
  const cfg = JSON.parse(await fs.readFile(path.join(ROOT, 'firebase-applet-config.json'), 'utf8'));
  const base = `https://firestore.googleapis.com/v1/projects/${cfg.projectId}/databases/${cfg.firestoreDatabaseId}/documents`;
  const mask = (fields) => fields.map((f) => `mask.fieldPaths=${encodeURIComponent(f)}`).join('&');

  async function getJson(url) {
    // Referer do site: necessário se a chave do Firebase estiver restrita ao domínio da clínica.
    const res = await fetch(url, { headers: { Accept: 'application/json', Referer: `${SITE}/` } });
    if (!res.ok) { let detail = ''; try { detail = (await res.text()).replace(/\s+/g, ' ').slice(0, 300); } catch (_) {} throw new Error(`${res.status} ${res.statusText} em ${url.split('?')[0]} ${detail}`); }
    return res.json();
  }
  // Mesma forma de leitura que o site usa (consulta runQuery), aceita pelas regras públicas.
  async function list(collection, fields) {
    const res = await fetch(`${base}:runQuery?key=${cfg.apiKey}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', Referer: `${SITE}/` },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: collection }],
          select: { fields: fields.map((f) => ({ fieldPath: f })) },
          limit: 500,
        },
      }),
    });
    if (!res.ok) { let detail = ''; try { detail = (await res.text()).replace(/\s+/g, ' ').slice(0, 300); } catch (_) {} throw new Error(`${res.status} ${res.statusText} em ${collection} (runQuery) ${detail}`); }
    const rows = await res.json();
    return (Array.isArray(rows) ? rows : [])
      .filter((r) => r && r.document)
      .map((r) => ({ id: r.document.name.split('/').pop(), ...decodeFields(r.document.fields) }));
  }
  async function getDoc(docPath, fields) {
    const json = await getJson(`${base}/${docPath}?${mask(fields)}&key=${cfg.apiKey}`);
    return decodeFields(json.fields);
  }
  async function safe(label, fn, fallback) {
    try { return await fn(); } catch (e) { console.warn(`[prerender] Aviso: não foi possível ler ${label}: ${e.message}`); if (process.env.GITHUB_ACTIONS) console.log(`::warning title=Prerender ${label}::${e.message}`); return fallback; }
  }

  const settings = await safe('settings/home', () => getDoc('settings/home', ['clinicName', 'heroTitle', 'heroSubtitle', 'heroText', 'seoTitle', 'seoText', 'insurancePlans', 'address', 'footerRights', 'psicoeducacaoText']), {});
  const specialists = (await loadEspecialistasHopeCore())
    ?? await safe('specialists', () => list('specialists', ['name', 'crp', 'councilType', 'customCouncil', 'noCouncil', 'spec', 'tags', 'desc', 'ageGroups', 'shifts', 'insurancePlans', 'slug', 'instagram', 'attendedAges', 'color']), []);
  const approaches = await safe('approaches', () => list('approaches', ['title', 'desc', 'details']), []);
  const insurance = await safe('insurance_plans', () => list('insurance_plans', ['name']), []);
  const articles = await safe('psicoeducacao_articles', () => list('psicoeducacao_articles', ['title', 'subtitle', 'content', 'createdAt', 'updatedAt', 'authorSlug']), []);
  return { settings, specialists, approaches, insurance, articles };
}

// ── Utilidades de texto/HTML ─────────────────────────────────────────────────
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const stripTags = (s) => String(s ?? '').replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>/gi, '\n').replace(/<[^>]+>/g, '').replace(/[*_#>`]/g, '').replace(/&nbsp;/g, ' ').trim();
const clip = (s, n) => { const t = stripTags(s).replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : t; };
const paragraphs = (s) => stripTags(s).split(/\n{1,}/).map((p) => p.trim()).filter(Boolean).map((p) => `<p>${esc(p)}</p>`).join('\n');
// Instagram: aceita @usuario, usuario ou link; mesma regra de src/lib/instagram.ts.
const instagramUsuario = (v) => { let u = String(v || '').trim(); const m = u.match(/instagram\.com\/([^/?#\s]+)/i); if (m) u = m[1]; u = u.replace(/^@+/, '').trim(); return /^[a-z0-9._]{1,30}$/i.test(u) ? u : ''; };
// Link curto: primeiro nome + último sobrenome (ex.: /brenna-vasconcelo). Mesma regra de src/lib/linkCurto.ts.
const linkCurto = (nome) => {
  const p = String(nome || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean);
  while (p.length && ['psi', 'psic', 'psicologa', 'psicologo', 'dr', 'dra'].includes(p[0])) p.shift();
  const u = p.filter((w) => !['da', 'de', 'do', 'das', 'dos', 'e'].includes(w));
  return !u.length ? '' : u.length === 1 ? u[0] : `${u[0]}-${u[u.length - 1]}`;
};
const isValidSlug = (slug) => typeof slug === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(slug) && !RESERVED.has(slug.toLowerCase());
const councilLabel = (s) => {
  if (s.noCouncil || !s.crp) return '';
  const type = s.councilType === 'Outro' ? (s.customCouncil || 'Registro') : (s.councilType || 'CRP');
  return `${type} ${s.crp}`;
};
// "Psicóloga"/"Psicólogo" para quem tem CRP; para outros conselhos, usa a especialidade cadastrada.
const roleLabel = (s) => {
  const council = councilLabel(s);
  if (council.startsWith('CRP')) return MASCULINOS.has(String(s.slug || '').toLowerCase()) ? 'Psicólogo' : 'Psicóloga';
  return s.spec || 'Especialista';
};
const toIsoDate = (v) => { const n = Number(v); return n > 0 ? new Date(n).toISOString().slice(0, 10) : undefined; };
// Resumo do artigo para a descrição do Google: começa pelo assunto (sem repetir o título que abre o texto).
// Título da página da profissional: "Nome Sobrenome – Psicóloga em Palhoça (SC)". Se passar de 60, usa só a 1ª especialidade (ex.: "Neuropsicopedagoga").
const nomeCurto = (nome) => { const p = String(nome || '').split(/\s+/).filter((w) => w && !['da', 'de', 'do', 'das', 'dos', 'e'].includes(w.toLowerCase())); return p.length > 1 ? `${p[0]} ${p[p.length - 1]}` : (p[0] || ''); };
const tituloEspecialista = (s, role) => {
  const t = `${nomeCurto(s.name)} – ${role} em Palhoça (SC)`;
  return t.length <= 60 ? t : `${nomeCurto(s.name)} – ${String(role).split(/\s+e\s+|,\s*/)[0]} em Palhoça (SC)`;
};
const textoArtigo = (a) => {
  const linhas = stripTags(a.content || '').split(/\n+/).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  if (linhas.length && linhas[0].toLowerCase() === String(a.title || '').toLowerCase()) linhas.shift();
  return [a.subtitle, ...linhas].filter(Boolean).map((l) => /[.!?:…]$/.test(l) ? l : `${l}.`).join(' ');
};
const resumoArtigo = (a) => clip(`${a.title}: ${textoArtigo(a)}`, 158);
const joinPt = (items) => {
  const list = items.filter(Boolean);
  if (list.length <= 1) return list.join('');
  return `${list.slice(0, -1).join(', ')} e ${list[list.length - 1]}`;
};

// ── Estrutura comum das páginas estáticas ────────────────────────────────────
const STYLE = `<style>
.ssr{font-family:Manrope,system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#1b2a3a;max-width:960px;margin:0 auto;padding:24px 16px 64px;line-height:1.6}
.ssr a{color:#0d4f7c}.ssr nav{display:flex;flex-wrap:wrap;gap:16px;font-weight:700;margin-bottom:32px}
.ssr h1{font-size:2rem;line-height:1.15;color:#0f3d63;margin:0 0 12px}.ssr h2{font-size:1.35rem;color:#0f3d63;margin:40px 0 12px}
.ssr h3{font-size:1.05rem;margin:20px 0 4px}.ssr ul{padding-left:20px}.ssr .ssr-cta{display:flex;flex-wrap:wrap;gap:12px;margin:20px 0}
.ssr .ssr-cta a{padding:10px 16px;border-radius:12px;font-weight:700;text-decoration:none;color:#fff;background:#0f3d63}
.ssr .ssr-cta a.wa{background:#1a7f43}.ssr .ssr-cta a.tg{background:#006fa6}.ssr .ssr-muted{color:#4a5a6a;font-size:.95rem}
.ssr dt{font-weight:700;margin-top:14px}.ssr dd{margin:4px 0 0}
.ssr h1.ssr-hero{font-size:3rem;line-height:1.1;letter-spacing:-.025em;color:#0e4269;margin:0 0 16px}@media(min-width:768px){.ssr h1.ssr-hero{font-size:4.5rem}}
.ssr h1,.ssr h2{font-weight:800}.ssr h3{font-weight:700}.ssr ul{list-style:disc}.ssr ol{list-style:decimal;padding-left:20px}.ssr li{margin:4px 0}
</style>`;

function nav() {
  return `<nav aria-label="Navegação principal">
<a href="/">Início</a><a href="/especialistas">Especialistas</a><a href="/abordagens">Abordagens</a><a href="/psicoeducacao">Psicoeducação</a><a href="/convenios">Convênios</a><a href="/contato">Endereço e contato</a>
</nav>`;
}
function ctas() {
  return `<div class="ssr-cta">
<a class="wa" href="${esc(CLINIC.whatsappUrl)}" rel="noopener">Agendar pelo WhatsApp</a>
<a class="tg" href="${esc(CLINIC.telegramUrl)}" rel="noopener">Agendar pelo Telegram</a>
</div>`;
}
function contactBlock() {
  return `<section aria-labelledby="ssr-contato">
<h2 id="ssr-contato">Endereço, horário e contato</h2>
<address style="font-style:normal">
<p><strong>${esc(CLINIC.name)}</strong><br>${esc(CLINIC.street)}<br>${esc(CLINIC.district)}, ${esc(CLINIC.city)} - ${esc(CLINIC.state)}, CEP ${esc(CLINIC.cep)}</p>
<p>Telefone e WhatsApp: <a href="tel:+5548991266921">${esc(CLINIC.phoneDisplay)}</a></p>
<p>Horário de atendimento: ${esc(CLINIC.hoursText)}</p>
<p><a href="${esc(CLINIC.mapUrl)}" rel="noopener">Ver no Google Maps</a></p>
</address>
${ctas()}
</section>`;
}
function footer() {
  return `<footer class="ssr-muted" style="margin-top:48px">
<p>${esc(CLINIC.name)} · ${esc(FULL_ADDRESS)} · ${esc(CLINIC.phoneDisplay)}</p>
</footer>`;
}
function wrap(inner) {
  return `${STYLE}<div class="ssr">${nav()}\n${inner}\n${footer()}</div>`;
}
// Topo das páginas independentes (Convênios, Contato): logo com link para o início.
const LOGO_TOPO = `<p><a href="/"><img src="/logo-hope.png" width="73" height="80" alt="Clínica Hope – início" style="height:80px;width:auto"></a></p>`;

const clinicRef = { '@type': 'MedicalClinic', '@id': `${SITE}/#clinica`, name: CLINIC.name, url: SITE };

/** Texto sem acento nem pontuação, para comparar nome de convênio vindo de fontes diferentes. */
const chaveTexto = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Convênios da psicóloga, pelo nome. O HopeCore manda nomes; o cadastro antigo do Firestore mandava ids. */
function nomesDosPlanos(s, plansById) {
  const porNome = new Map([...plansById.values()].map((n) => [chaveTexto(n), n]));
  return (s.insurancePlans || []).map((v) => plansById.get(v) || porNome.get(chaveTexto(v))).filter(Boolean);
}

function specialistCard(s, plansById) {
  const council = councilLabel(s);
  const plans = nomesDosPlanos(s, plansById);
  const link = isValidSlug(s.slug) ? `/${s.slug}` : '/especialistas';
  return `<article>
<h3><a href="${esc(link)}">${esc(s.name)}</a></h3>
<p class="ssr-muted">${esc([s.spec, council].filter(Boolean).join(' · '))}</p>
${s.desc ? `<p>${esc(clip(s.desc, 280))}</p>` : ''}
${(s.ageGroups || []).length ? `<p>Atende: ${esc(joinPt(s.ageGroups))}.</p>` : ''}
${plans.length ? `<p>Convênios: ${esc(joinPt(plans))}.</p>` : ''}
</article>`;
}

// ── Montagem das páginas ─────────────────────────────────────────────────────
function buildPages(data) {
  const { settings = {}, approaches = [], articles = [] } = data;
  // Profissionais desligadas não ganham página, nem entram no mapa do site e no llms.txt (Jorge, 22/10/2026).
  // O cadastro continua no Firebase; para voltar, basta tirar o endereço desta lista.
  const specialists = (data.specialists || []).filter((s) => s && s.name && !DESLIGADAS.has(String(s.slug || '').toLowerCase()) && !isPlaceholder(s))
    // Nome limpo para Google/IAs: sem o prefixo "Psi." (o título já diz Psicóloga/Psicólogo) e sem espaços duplos.
    .map((s) => ({ ...s, name: String(s.name).replace(/^psi\.?\s+/i, '').replace(/\s+/g, ' ').trim(), spec: s.spec ? String(s.spec).replace(/\s+/g, ' ').trim() : s.spec }))
    // Link principal para o Google (ex.: /novo-especialista → /aline-gazal). O antigo vira cópia com canonical no novo.
    .map((s) => { const novo = LINK_PRINCIPAL.get(String(s.slug || '').toLowerCase()); return novo ? { ...s, slugAntigo: s.slug, slug: novo } : s; });

  // Artigos com link próprio e autora (padrão: Beatriz Santiago). Slugs repetidos ganham -2, -3...
  const specBySlug = new Map(specialists.filter((s) => isValidSlug(s.slug)).map((s) => [String(s.slug).toLowerCase(), s]));
  const usedArticleSlugs = new Set();
  const authoredArticles = [...articles].filter((a) => a && a.title).sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0)).map((a) => {
    let slug = slugArtigo(a.title) || String(a.id || '').toLowerCase();
    if (usedArticleSlugs.has(slug)) { let n = 2; while (usedArticleSlugs.has(`${slug}-${n}`)) n++; slug = `${slug}-${n}`; }
    usedArticleSlugs.add(slug);
    const author = specBySlug.get(String(a.authorSlug || AUTOR_PADRAO_SLUG).toLowerCase()) || null;
    return { ...a, title: String(a.title).replace(/\s+/g, ' ').trim(), slug, author };
  });
  const personRef = (s) => {
    const council = s.slug === AUTOR_PADRAO_SLUG ? AUTORA_PADRAO_ASSINATURA.crp : councilLabel(s);
    return { '@type': 'Person', '@id': `${SITE}/${s.slug}#pessoa`, name: s.slug === AUTOR_PADRAO_SLUG ? AUTORA_PADRAO_ASSINATURA.nome : s.name, ...(s.slug === AUTOR_PADRAO_SLUG && s.name !== AUTORA_PADRAO_ASSINATURA.nome ? { alternateName: s.name } : {}), url: `${SITE}/${s.slug}`, jobTitle: roleLabel(s), ...(council ? { identifier: council } : {}), worksFor: clinicRef };
  };
  const byline = (s) => s ? `Escrito por <a href="/${esc(s.slug)}">${esc(s.name)}</a>${councilLabel(s) ? ` · ${esc(councilLabel(s))}` : ''} · ${esc(CLINIC.name)}, ${esc(CLINIC.city)} - ${esc(CLINIC.state)}` : `Publicado por ${esc(CLINIC.name)}, ${esc(CLINIC.city)} - ${esc(CLINIC.state)}`;

  // Convênios: coleção insurance_plans + os da home (mesmo id), sem duplicar nomes.
  const plansById = new Map();
  for (const p of [...(settings.insurancePlans || []), ...(data.insurance || [])]) {
    if (p && p.id && p.name && !plansById.has(p.id)) plansById.set(p.id, p.name);
  }
  const planNames = [...new Set([...plansById.values()])];

  const heroTitle = settings.heroTitle || CLINIC.heroTitle;
  const heroText = settings.heroText || CLINIC.heroText;
  const specialistNames = specialists.map((s) => s.name);

  const faq = [
    ['Onde fica a Clínica Hope?', `A Clínica Hope fica na ${FULL_ADDRESS}.`],
    ['Qual é o horário de atendimento da Clínica Hope?', CLINIC.hoursText],
    ['A Clínica Hope atende quais idades?', `Atendemos ${CLINIC.audienceText.charAt(0).toLowerCase()}${CLINIC.audienceText.slice(1)}`],
    ['Como agendar uma consulta na Clínica Hope?', `Pelo WhatsApp ou Telegram no número ${CLINIC.phoneDisplay}, ou pelo site clinicahopebrasil.com.br escolhendo o(a) especialista.`],
  ];
  if (planNames.length) faq.push(['Quais convênios a Clínica Hope aceita?', `${joinPt(planNames)}.`]);
  if (specialistNames.length) faq.push(['Quem são os profissionais da Clínica Hope?', `${joinPt(specialistNames)}.`]);

  const pages = [];

  // Início
  pages.push({
    file: 'index.html',
    url: `${SITE}/`,
    title: 'Clínica Hope | Clínica de Psicologia em Palhoça - SC',
    description: `Clínica de psicologia no Pagani, Palhoça - SC. Atendimento para crianças a partir de 3 anos, adolescentes e adultos. Agende pelo WhatsApp ${CLINIC.phoneDisplay}.`,
    body: wrap(`<header>
<p class="ssr-muted">Bem-vindo à ${esc(CLINIC.name)}</p>
<h1 class="ssr-hero">${esc(heroTitle)}</h1>
<p>${esc(heroText)}</p>
${ctas()}
</header>
<section aria-labelledby="ssr-publico"><h2 id="ssr-publico">Para quem é o atendimento</h2><p>${esc(CLINIC.audienceText)}</p></section>
${specialists.length ? `<section aria-labelledby="ssr-esp"><h2 id="ssr-esp">Nossos especialistas</h2>\n${specialists.map((s) => specialistCard(s, plansById)).join('\n')}\n<p><a href="/especialistas">Ver todos os especialistas</a></p></section>` : ''}
${approaches.length ? `<section aria-labelledby="ssr-abord"><h2 id="ssr-abord">Abordagens terapêuticas</h2><ul>${approaches.map((a) => `<li><strong>${esc(a.title)}</strong>${a.desc ? ` — ${esc(clip(a.desc, 200))}` : ''}</li>`).join('')}</ul><p><a href="/abordagens">Saiba mais sobre as abordagens</a></p></section>` : ''}
${planNames.length ? `<section aria-labelledby="ssr-conv"><h2 id="ssr-conv">Convênios aceitos</h2><ul>${planNames.map((n) => `<li>${esc(n)}</li>`).join('')}</ul></section>` : ''}
${settings.seoTitle || settings.seoText ? `<section><h2>${esc(settings.seoTitle || 'Sobre a clínica')}</h2>${paragraphs(settings.seoText || '')}</section>` : ''}
${contactBlock()}
<section aria-labelledby="ssr-faq"><h2 id="ssr-faq">Perguntas frequentes</h2><dl>${faq.map(([q, a]) => `<dt>${esc(q)}</dt><dd>${esc(a)}</dd>`).join('')}</dl></section>`),
    jsonld: [{
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
    }],
  });

  // Especialistas
  pages.push({
    file: 'especialistas.html',
    url: `${SITE}/especialistas`,
    title: 'Psicólogos em Palhoça | Especialistas da Clínica Hope',
    // Até 160 caracteres: quantos são, para quem atendem e como agendar (os nomes ficam na página). Jorge, 02/12/2026.
    description: clip(`Conheça os ${specialistNames.length ? `${specialistNames.length} ` : ''}psicólogos e especialistas da Clínica Hope em Palhoça - SC, para crianças, adolescentes e adultos. Agende pelo WhatsApp ${CLINIC.phoneDisplay}.`, 158),
    body: wrap(`<h1>Especialistas da Clínica Hope em Palhoça</h1>
<p>${esc(CLINIC.audienceText)}</p>
${specialists.map((s) => specialistCard(s, plansById)).join('\n') || '<p>Consulte nossa equipe pelo WhatsApp.</p>'}
${contactBlock()}`),
    jsonld: [],
  });

  // Página de cada especialista
  for (const s of specialists) {
    if (!isValidSlug(s.slug)) continue;
    const council = councilLabel(s);
    const plans = nomesDosPlanos(s, plansById);
    const tags = realTags(s);
    const role = roleLabel(s);
    const myArticles = authoredArticles.filter((a) => a.author && a.author.slug === s.slug);
    pages.push({
      file: `${s.slug}.html`,
      url: `${SITE}/${s.slug}`,
      // Título pensado para quem pesquisa o nome da profissional (nome + registro + cidade).
      // Sem "| Clínica Hope" no fim: o título já passava de 60 caracteres e era cortado no Google (auditoria SEO 02/12/2026).
      // Título curto (até 60 caracteres): primeiro nome + último sobrenome. Nome completo e registro seguem no H1, na descrição e nos dados do Google (Jorge, 02/12/2026).
      title: tituloEspecialista(s, role),
      description: clip(`${s.name}${council ? ` (${council})` : ''}, ${role.toLowerCase()}${s.spec && s.spec !== role ? ` – ${s.spec}` : ''}, na Clínica Hope, Pagani, Palhoça - SC. ${s.desc || ''}`, 158),
      body: wrap(`<article>
<h1>${esc(s.name)}</h1>
<p class="ssr-muted">${esc([role, s.spec !== role ? s.spec : '', council].filter(Boolean).join(' · '))} · ${esc(CLINIC.name)}, ${esc(CLINIC.city)} - ${esc(CLINIC.state)}</p>
${paragraphs(s.desc || '')}
${tags.length ? `<h2>Áreas de atuação</h2><ul>${tags.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
${myArticles.length ? `<h2>Artigos escritos por ${esc(s.name)}</h2><ul>${myArticles.map((a) => `<li><a href="/artigos/${esc(a.slug)}">${esc(a.title)}</a></li>`).join('')}</ul>` : ''}
${(s.ageGroups || []).length ? `<h2>Público atendido</h2><p>${esc(joinPt(s.ageGroups))}.</p>` : ''}
${(s.shifts || []).length ? `<h2>Turnos de atendimento</h2><p>${esc(joinPt(s.shifts))}.</p>` : ''}
${plans.length ? `<h2>Convênios</h2><ul>${plans.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>` : ''}
${instagramUsuario(s.instagram) ? `<p>Instagram: <a href="https://www.instagram.com/${esc(instagramUsuario(s.instagram))}/" rel="noopener">@${esc(instagramUsuario(s.instagram))}</a></p>` : ''}
</article>
<p><a href="/especialistas">Ver todos os especialistas</a></p>
${contactBlock()}`),
      jsonld: [{
        '@context': 'https://schema.org',
        '@type': 'Person',
        '@id': `${SITE}/${s.slug}#pessoa`,
        name: s.name,
        url: `${SITE}/${s.slug}`,
        jobTitle: role,
        ...(s.spec && s.spec !== role ? { knowsAbout: [s.spec, ...tags] } : (tags.length ? { knowsAbout: tags } : {})),
        ...(council ? { identifier: council } : {}),
        ...(s.desc ? { description: clip(s.desc, 300) } : {}),
        ...(instagramUsuario(s.instagram) ? { sameAs: [`https://www.instagram.com/${instagramUsuario(s.instagram)}/`] } : {}),
        worksFor: clinicRef,
        workLocation: { '@type': 'Place', name: CLINIC.name, address: FULL_ADDRESS },
      }],
    });
  }

  // Abordagens
  pages.push({
    file: 'abordagens.html',
    url: `${SITE}/abordagens`,
    title: 'Abordagens Terapêuticas | Clínica Hope Palhoça',
    description: clip(`Abordagens terapêuticas oferecidas na Clínica Hope, em Palhoça - SC${approaches.length ? `: ${joinPt(approaches.map((a) => a.title))}` : ''}.`, 158),
    body: wrap(`<h1>Abordagens terapêuticas na Clínica Hope</h1>
${approaches.map((a) => `<section><h2>${esc(a.title)}</h2>${paragraphs(a.desc || '')}${paragraphs(a.details || '')}</section>`).join('\n') || '<p>Consulte as abordagens pelo WhatsApp.</p>'}
${contactBlock()}`),
    jsonld: [],
  });

  // Psicoeducação
  const sortedArticles = [...articles].filter((a) => a && a.title).sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0));
  pages.push({
    file: 'psicoeducacao.html',
    url: `${SITE}/psicoeducacao`,
    title: 'Psicoeducação | Artigos sobre Saúde Mental - Clínica Hope',
    description: clip(`Artigos de psicoeducação da Clínica Hope, clínica de psicologia em Palhoça - SC${sortedArticles.length ? `: ${sortedArticles.slice(0, 3).map((a) => a.title).join(', ')}` : ''}.`, 158),
    body: wrap(`<h1>Psicoeducação</h1>
<p>Conteúdos da Clínica Hope sobre saúde mental e desenvolvimento emocional.</p>
${authoredArticles.map((a) => `<article><h2><a href="/artigos/${esc(a.slug)}">${esc(a.title)}</a></h2>${a.subtitle ? `<p class="ssr-muted">${esc(a.subtitle)}</p>` : ''}<p class="ssr-muted">${byline(a.author)}</p><p>${esc(clip(textoArtigo(a), 280))}</p><p><a href="/artigos/${esc(a.slug)}">Ler artigo completo</a></p></article>`).join('\n')}
${contactBlock()}`),
    jsonld: sortedArticles.length ? [{
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      itemListElement: authoredArticles.map((a, i) => ({ '@type': 'ListItem', position: i + 1, url: `${SITE}/artigos/${a.slug}`, item: { '@type': 'Article', headline: a.title, url: `${SITE}/artigos/${a.slug}`, ...(a.subtitle ? { description: a.subtitle } : {}), author: a.author ? personRef(a.author) : clinicRef, publisher: clinicRef } })),
    }] : [],
  });

  // Uma página por artigo: /artigos/<slug>, assinada pela autora (para o Google e as IAs citarem).
  for (const a of authoredArticles) {
    const s = a.author;
    const published = toIsoDate(a.createdAt);
    const modified = toIsoDate(a.updatedAt) || published;
    pages.push({
      file: `artigos/${a.slug}.html`,
      url: `${SITE}/artigos/${a.slug}`,
      // Título para o Google aprovado pelo Jorge (02/12/2026); artigo novo sem título aqui usa o formato padrão.
      title: TITULOS_SEO_ARTIGOS.get(a.slug) || `${a.title}${s ? ` – por ${s.name}` : ''} | Clínica Hope Palhoça`,
      // Descrição começa pelo assunto (antes começava por "Por Beatriz Santiago (CRP…)"); a autora segue no título e na assinatura.
      description: resumoArtigo(a),
      lastmod: modified,
      body: wrap(`<article>
<p class="ssr-muted"><a href="/psicoeducacao">Psicoeducação</a></p>
<h1>${esc(a.title)}</h1>
${a.subtitle ? `<p class="ssr-muted">${esc(a.subtitle)}</p>` : ''}
<p class="ssr-muted">${byline(s)}${published ? ` · <time datetime="${published}">${published.split('-').reverse().join('/')}</time>` : ''}</p>
${paragraphs(a.content || '')}
${!s || s.slug === AUTOR_PADRAO_SLUG ? `<p class="ssr-muted">${esc(AUTORA_PADRAO_ASSINATURA.nome)} · ${esc(AUTORA_PADRAO_ASSINATURA.crp)}</p>` : ''}
</article>
${authoredArticles.length > 1 ? `<section aria-labelledby="ssr-leia"><h2 id="ssr-leia">Leia também</h2><ul>${[1, 2, 3, 4].map((k) => authoredArticles[(authoredArticles.indexOf(a) + k) % authoredArticles.length]).filter((o, i, arr) => o.slug !== a.slug && arr.indexOf(o) === i).map((o) => `<li><a href="/artigos/${esc(o.slug)}">${esc(o.title)}</a></li>`).join('')}</ul></section>` : ''}
${s ? `<section aria-labelledby="ssr-autora"><h2 id="ssr-autora">Sobre a autora</h2><p><a href="/${esc(s.slug)}"><strong>${esc(s.name)}</strong></a>${councilLabel(s) ? ` · ${esc(councilLabel(s))}` : ''}</p>${s.desc ? `<p>${esc(clip(s.desc, 300))}</p>` : ''}</section>` : ''}
<p><a href="/psicoeducacao">Ver todos os artigos</a></p>
${contactBlock()}`),
      jsonld: [{
        '@context': 'https://schema.org',
        '@type': 'Article',
        headline: a.title,
        ...(a.subtitle ? { description: a.subtitle } : {}),
        url: `${SITE}/artigos/${a.slug}`,
        mainEntityOfPage: `${SITE}/artigos/${a.slug}`,
        inLanguage: 'pt-BR',
        ...(published ? { datePublished: published } : {}),
        ...(modified ? { dateModified: modified } : {}),
        author: s ? personRef(s) : clinicRef,
        publisher: { ...clinicRef, logo: { '@type': 'ImageObject', url: `${SITE}/logo-hope.png` } },
        image: `${SITE}/og-image.png`,
      }, {
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Início', item: `${SITE}/` },
          { '@type': 'ListItem', position: 2, name: 'Psicoeducação', item: `${SITE}/psicoeducacao` },
          { '@type': 'ListItem', position: 3, name: a.title, item: `${SITE}/artigos/${a.slug}` },
        ],
      }],
    });
  }

  // Convênios e como agendar (auditoria SEO 08/12/2026): quem atende por cada convênio, sempre presencial. Só fatos da clínica.
  // Página independente (standalone): não carrega o aplicativo, então o texto é o mesmo para o visitante, o Google e as IAs.
  const planosComProfissionais = [...plansById.entries()].map(([, nome]) => ({ nome, lista: specialists.filter((s) => isValidSlug(s.slug) && nomesDosPlanos(s, plansById).includes(nome)) })).filter((p) => p.nome);
  pages.push({
    file: 'convenios.html',
    url: `${SITE}/convenios`,
    standalone: true,
    title: 'Psicólogos por convênio em Palhoça | Clínica Hope',
    description: clip(`Convênios aceitos na Clínica Hope, no Pagani, Palhoça - SC${planNames.length ? `: ${joinPt(planNames)}` : ''}. Veja quem atende por cada convênio e agende pelo WhatsApp ${CLINIC.phoneDisplay}.`, 158),
    body: wrap(`${LOGO_TOPO}
<h1>Convênios aceitos e como agendar na Clínica Hope</h1>
<p>A ${esc(CLINIC.name)} fica no bairro ${esc(CLINIC.district)}, em ${esc(CLINIC.city)} - ${esc(CLINIC.state)}, e atende ${esc(CLINIC.audienceText.charAt(0).toLowerCase() + CLINIC.audienceText.slice(1))} Os atendimentos por convênio são presenciais, na clínica.</p>
${ctas()}
${planosComProfissionais.map((p) => `<section><h2>${esc(p.nome)}</h2>${p.lista.length ? `<p>${/particular/i.test(p.nome) ? 'Profissionais com atendimento particular na Clínica Hope:' : /reembolso/i.test(p.nome) ? 'Profissionais que atendem com recibo para reembolso do convênio:' : `Profissionais que atendem pelo convênio ${esc(p.nome)} na Clínica Hope:`}</p><ul>${p.lista.map((s) => `<li><a href="/${esc(s.slug)}">${esc(s.name)}</a> — ${esc([roleLabel(s), councilLabel(s)].filter(Boolean).join(' · '))}${(s.ageGroups || []).length ? `. Atende: ${esc(joinPt(s.ageGroups).toLowerCase())}` : ''}</li>`).join('')}</ul>` : '<p>Consulte a disponibilidade pelo WhatsApp.</p>'}</section>`).join('\n')}
<section><h2>Como agendar</h2><ol><li>Escolha o(a) profissional em <a href="/especialistas">Especialistas</a> e veja os dias e horários livres.</li><li>Ou chame no WhatsApp ou Telegram no ${esc(CLINIC.phoneDisplay)} e informe o convênio.</li></ol></section>
${contactBlock()}`),
    jsonld: [{
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Início', item: `${SITE}/` },
        { '@type': 'ListItem', position: 2, name: 'Convênios', item: `${SITE}/convenios` },
      ],
    }],
  });

  // Endereço e contato (auditoria SEO 08/12/2026): nome, endereço, telefone e horário iguais aos do Perfil da Empresa no Google.
  pages.push({
    file: 'contato.html',
    url: `${SITE}/contato`,
    standalone: true,
    title: 'Endereço e contato | Clínica Hope – Pagani, Palhoça',
    description: clip(`Clínica Hope: ${FULL_ADDRESS}. Telefone e WhatsApp ${CLINIC.phoneDisplay}. ${CLINIC.hoursText}`, 158),
    body: wrap(`${LOGO_TOPO}
<h1>Endereço e contato da Clínica Hope</h1>
<p>Clínica de psicologia no bairro ${esc(CLINIC.district)}, em ${esc(CLINIC.city)} - ${esc(CLINIC.state)}. ${esc(CLINIC.audienceText)}</p>
${contactBlock()}
<section><h2>Agendamento</h2><p>Escolha o(a) profissional e o horário em <a href="/especialistas">Especialistas</a>, ou fale com a clínica pelo WhatsApp ou Telegram. Convênios aceitos: veja em <a href="/convenios">Convênios</a>.</p></section>`),
    jsonld: [{
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Início', item: `${SITE}/` },
        { '@type': 'ListItem', position: 2, name: 'Endereço e contato', item: `${SITE}/contato` },
      ],
    }],
  });

  return { pages, specialists, approaches, planNames, articles: sortedArticles, authoredArticles, plansById };
}

// ── Aplicar no template gerado pelo Vite ─────────────────────────────────────
function setAttr(html, regex, value) {
  return regex.test(html) ? html.replace(regex, (_m, pre, post) => `${pre}${esc(value)}${post}`) : html;
}
function renderPage(template, page) {
  let html = template;
  html = html.replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(page.title)}</title>`);
  html = setAttr(html, /(<meta name="description" content=")[^"]*(")/, page.description);
  html = setAttr(html, /(<link rel="canonical" href=")[^"]*(")/, page.url);
  html = setAttr(html, /(<meta property="og:url" content=")[^"]*(")/, page.url);
  html = setAttr(html, /(<meta property="og:title" content=")[^"]*(")/, page.title);
  html = setAttr(html, /(<meta property="og:description" content=")[^"]*(")/, page.description);
  html = setAttr(html, /(<meta name="twitter:title" content=")[^"]*(")/, page.title);
  html = setAttr(html, /(<meta name="twitter:description" content=")[^"]*(")/, page.description);
  // Caminhos absolutos para os arquivos do Vite (base './'), seguro em qualquer rota.
  html = html.replace(/(src|href)="\.\/assets\//g, '$1="/assets/');
  const ld = (page.jsonld || []).map((j) => `<script type="application/ld+json">${JSON.stringify(j).replace(/</g, '\\u003c')}</script>`).join('\n    ');
  if (ld) html = html.replace('</head>', `    ${ld}\n  </head>`);
  html = html.replace('<div id="root"></div>', `<div id="root">${page.body}</div>`);
  // Página independente: sem o aplicativo (nada substitui o texto). Mantém o CSS, as fontes e as tags de medição.
  if (page.standalone) html = html.replace(/\s*<script type="module"[^>]*><\/script>/g, '').replace(/\s*<link rel="modulepreload"[^>]*>/g, '');
  return html;
}

function buildSitemap(pages) {
  // lastmod só com data real de alteração (artigos). Antes ia a data do deploy em todas, e o Google passa a ignorar o campo.
  const urls = pages.map((p) => `  <url><loc>${esc(p.url)}</loc>${p.lastmod ? `<lastmod>${p.lastmod}</lastmod>` : ''}</url>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

function buildLlmsTxt({ specialists, approaches, planNames, articles, authoredArticles = [] }) {
  const lines = [
    '# Clínica Hope — Clínica de Psicologia em Palhoça (SC)',
    '',
    `> ${CLINIC.heroText}`,
    '',
    '## Informações da clínica',
    `- Nome: ${CLINIC.name} (${CLINIC.legalName})`,
    `- Endereço: ${FULL_ADDRESS}`,
    `- Telefone e WhatsApp: ${CLINIC.phoneDisplay}`,
    `- Horário: ${CLINIC.hoursText}`,
    `- Público atendido: ${CLINIC.audienceText}`,
    `- Agendamento: WhatsApp ou Telegram no ${CLINIC.phoneDisplay}, ou pelo site ${SITE}`,
    `- Mapa: ${CLINIC.mapUrl}`,
    '',
  ];
  if (planNames.length) lines.push('## Convênios aceitos', ...planNames.map((n) => `- ${n}`), '');
  if (specialists.length) {
    lines.push('## Especialistas');
    for (const s of specialists) {
      const council = councilLabel(s);
      const url = isValidSlug(s.slug) ? `${SITE}/${s.slug}` : `${SITE}/especialistas`;
      const extra = [s.spec, council, (s.ageGroups || []).length ? `atende ${joinPt(s.ageGroups).toLowerCase()}` : ''].filter(Boolean).join('; ');
      lines.push(`- [${s.name}](${url})${extra ? `: ${extra}` : ''}`);
    }
    lines.push('');
  }
  if (approaches.length) lines.push('## Abordagens terapêuticas', ...approaches.map((a) => `- ${a.title}${a.desc ? `: ${clip(a.desc, 160)}` : ''}`), '');
  if (authoredArticles.length) {
    lines.push('## Artigos de psicoeducação');
    for (const a of authoredArticles) {
      const by = a.author ? ` — por ${a.author.name}${councilLabel(a.author) ? ` (${councilLabel(a.author)})` : ''}` : '';
      lines.push(`- [${a.title}](${SITE}/artigos/${a.slug})${by}${a.subtitle ? `: ${clip(a.subtitle, 140)}` : ''}`);
    }
    lines.push('');
  }
  lines.push('## Páginas', `- [Início](${SITE}/)`, `- [Especialistas](${SITE}/especialistas)`, `- [Convênios e como agendar](${SITE}/convenios)`, `- [Endereço e contato](${SITE}/contato)`, `- [Abordagens](${SITE}/abordagens)`, `- [Psicoeducação](${SITE}/psicoeducacao)${articles.length ? ` — ${articles.length} artigo(s)` : ''}`, '');
  return lines.join('\n');
}

// ── Execução ─────────────────────────────────────────────────────────────────
async function main() {
  const templatePath = path.join(DIST, 'index.html');
  const template = await fs.readFile(templatePath, 'utf8');
  if (!template.includes('<div id="root"></div>')) {
    console.warn('[prerender] dist/index.html já foi pré-renderizado ou mudou de formato. Nada a fazer.');
    return;
  }

  const data = process.env.PRERENDER_MOCK
    ? JSON.parse(await fs.readFile(process.env.PRERENDER_MOCK, 'utf8'))
    : await loadFromFirestore();

  const result = buildPages(data);
  for (const page of result.pages) {
    await fs.mkdir(path.dirname(path.join(DIST, page.file)), { recursive: true });
    await fs.writeFile(path.join(DIST, page.file), renderPage(template, page), 'utf8');
  }
  // Link curto de cada profissional: mesma página do link completo (canonical aponta para o completo; fora do sitemap).
  const todos = (data.specialists || []).filter((s) => s && s.name);
  const contagem = new Map();
  for (const s of todos) { const c = linkCurto(s.name); if (c) contagem.set(c, (contagem.get(c) || 0) + 1); }
  const slugs = new Set(todos.map((s) => String(s.slug || '').toLowerCase()).filter(Boolean));
  let curtos = 0;
  for (const s of result.specialists) {
    const c = linkCurto(s.name);
    if (!isValidSlug(s.slug) || !c || c === String(s.slug).toLowerCase() || contagem.get(c) > 1 || slugs.has(c) || RESERVED.has(c)) continue;
    await fs.copyFile(path.join(DIST, `${s.slug}.html`), path.join(DIST, `${c}.html`));
    curtos++;
  }
  console.log(`[prerender] ${curtos} links curtos de profissionais.`);
  // Link antigo (ex.: /novo-especialista) continua abrindo, como cópia com canonical no link principal; fora do sitemap.
  for (const s of result.specialists) {
    if (s.slugAntigo && isValidSlug(s.slugAntigo) && isValidSlug(s.slug)) await fs.copyFile(path.join(DIST, `${s.slug}.html`), path.join(DIST, `${s.slugAntigo}.html`));
  }
  // Páginas que não devem aparecer no Google: 404 (cópia vazia da home) e /validar (validação de declaração).
  for (const f of ['404.html', path.join('validar', 'index.html')]) {
    try {
      const p = path.join(DIST, f);
      await fs.writeFile(p, (await fs.readFile(p, 'utf8')).replace(/(<meta name="robots" content=")[^"]*(")/, '$1noindex, follow$2'), 'utf8');
    } catch (_) { /* arquivo ausente: nada a fazer */ }
  }
  // Cópia dos dados públicos (só texto, sem fotos) para o próprio site usar quando o Firebase não responde
  // (robô do Google, internet fraca, cota esgotada). Antes o site mostrava "Nenhum artigo publicado ainda" (auditoria SEO 08/12/2026).
  const ok = (lista) => Array.isArray(lista) && lista.length > 0;
  if (ok(data.specialists) || ok(data.articles)) {
    const copia = {
      geradoEm: new Date().toISOString(),
      settings: { ...(data.settings || {}), insurancePlans: undefined },
      specialists: (data.specialists || []).filter((s) => s && s.name && !DESLIGADAS.has(String(s.slug || '').toLowerCase())),
      approaches: data.approaches || [],
      insurancePlans: [...result.plansById.entries()].map(([id, name]) => ({ id, name, logo: '' })),
      articles: result.articles,
    };
    await fs.writeFile(path.join(DIST, 'dados-site.json'), JSON.stringify(copia), 'utf8');
  }
  // Endereço com barra no final (/especialistas/) abria "não encontrado"; agora abre a mesma página (canonical continua sem a barra).
  for (const nome of ['especialistas', 'abordagens', 'psicoeducacao', 'convenios', 'contato']) {
    try {
      await fs.mkdir(path.join(DIST, nome), { recursive: true });
      await fs.copyFile(path.join(DIST, `${nome}.html`), path.join(DIST, nome, 'index.html'));
    } catch (_) { /* página não gerada: nada a fazer */ }
  }
  await fs.writeFile(path.join(DIST, 'sitemap.xml'), buildSitemap(result.pages), 'utf8');
  await fs.writeFile(path.join(DIST, 'llms.txt'), buildLlmsTxt(result), 'utf8');

  console.log(`[prerender] OK: ${result.pages.length} páginas (${result.specialists.length} especialistas, ${result.approaches.length} abordagens, ${result.planNames.length} convênios, ${result.articles.length} artigos).`);
}

main().catch((e) => {
  console.warn(`[prerender] Aviso: pré-renderização ignorada, site segue normal. Motivo: ${e.message}`);
  process.exit(0);
});
