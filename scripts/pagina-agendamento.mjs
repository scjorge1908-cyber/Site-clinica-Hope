// Gera dist/agendamento/index.html — a página que o paciente abre pelo link do WhatsApp.
//
// Por que um arquivo separado em vez de deixar o 404.html servir essa rota:
// o WhatsApp, ao montar o cartão de pré-visualização do link, NÃO executa JavaScript. Ele lê as
// meta tags do HTML cru. Servida pelo 404.html, a rota mostraria o cartão genérico do site
// ("Clínica Hope | Clínica Multidisciplinar..."). Com este arquivo, o cartão fala do agendamento:
// é ele que tira o medo de clicar num link recebido pedindo CPF e documentos.
//
// Por isso o endereço é /agendamento?c=<código> e não /agendamento/<código>: no GitHub Pages,
// o que decide qual arquivo é servido é o caminho, e a query não altera isso. Com o código no
// caminho, cairíamos de novo no 404.html e perderíamos o cartão.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const TITULO = 'Complete seu agendamento · Clínica Hope';
const DESCRICAO = 'Falta pouco para o seu agendamento na Clínica Hope. Preencha seus dados em alguns minutos, com segurança.';
const IMAGEM = 'https://clinicahopebrasil.com.br/agendamento-og.png';
const URL = 'https://clinicahopebrasil.com.br/agendamento';

const trocar = (html, atributo, valor, conteudo) => {
  const re = new RegExp(`(<meta\\s+${atributo}="${valor}"\\s+content=")[^"]*(")`, 'i');
  return re.test(html) ? html.replace(re, `$1${conteudo}$2`) : html;
};

let html = readFileSync('dist/index.html', 'utf8');

// Caminhos relativos viram absolutos: a página mora em /agendamento/, não na raiz.
html = html.replace(/(src|href)="\.\//g, '$1="/');

html = html.replace(/<title>[^<]*<\/title>/i, `<title>${TITULO}</title>`);
html = trocar(html, 'name', 'description', DESCRICAO);
html = trocar(html, 'property', 'og:title', TITULO);
html = trocar(html, 'property', 'og:description', DESCRICAO);
html = trocar(html, 'property', 'og:image', IMAGEM);
html = trocar(html, 'property', 'og:image:alt', 'Falta pouco para o seu agendamento na Clínica Hope');
html = trocar(html, 'property', 'og:url', URL);
html = trocar(html, 'name', 'twitter:title', TITULO);
html = trocar(html, 'name', 'twitter:description', DESCRICAO);
html = trocar(html, 'name', 'twitter:image', IMAGEM);

// Link de agendamento é pessoal e tem prazo: não deve ser indexado nem aparecer em busca.
html = trocar(html, 'name', 'robots', 'noindex, nofollow');
html = html.replace(/<link rel="canonical"[^>]*>/i, `<link rel="canonical" href="${URL}" />`);

mkdirSync('dist/agendamento', { recursive: true });
writeFileSync('dist/agendamento/index.html', html);

// Conferência: o cartão só funciona se as três meta tags saírem corretas.
const confere = [
  [`<title>${TITULO}</title>`, 'título'],
  [`og:title" content="${TITULO}"`, 'og:title'],
  [`og:image" content="${IMAGEM}"`, 'og:image'],
  ['noindex', 'robots'],
];
const faltando = confere.filter(([t]) => !html.includes(t)).map(([, n]) => n);
if (faltando.length) {
  console.error(`[agendamento] meta tags não aplicadas: ${faltando.join(', ')}`);
  process.exit(1);
}
console.log('[agendamento] dist/agendamento/index.html gerado com o cartão do WhatsApp.');
