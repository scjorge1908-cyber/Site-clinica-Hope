/**
 * Atribuição de origem do visitante — Clínica Hope (dez/2026)
 *
 * Problema que este arquivo resolve: a clínica paga por clique no Google e na Meta,
 * mas o contato chega pelo WhatsApp, fora do site. Sem um elo entre o clique no anúncio
 * e a conversa, não há como saber qual campanha traz paciente — e foi exatamente isso
 * que manteve as conversões do Google Ads zeradas desde sempre.
 *
 * Como funciona:
 *  1. Na primeira visita guardamos de onde a pessoa veio (gclid/gbraid/wbraid do Google,
 *     fbclid da Meta, utm_*, e o site que a indicou) e geramos um código curto (ref).
 *  2. Esse ref é anexado à mensagem que o visitante envia no WhatsApp.
 *  3. O administrativo registra o ref no HopeCore junto com o paciente.
 *  4. Quando o paciente agenda e comparece, o ref permite devolver essa conversão real
 *     ao Google Ads (importação de conversões off-line pelo gclid).
 *
 * Guardamos a PRIMEIRA origem e a ÚLTIMA separadamente: a primeira diz quem descobriu a
 * clínica, a última diz quem fechou. As duas respondem perguntas diferentes e brigar por
 * uma só atribuição costuma esconder o papel do topo do funil.
 */

const CHAVE = 'hope_atribuicao_v1';
const VALIDADE_DIAS = 90; // mesma janela de conversão de clique configurada no Google Ads

export type Origem = {
  gclid?: string;
  gbraid?: string;
  wbraid?: string;
  fbclid?: string;
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_term?: string;
  utm_content?: string;
  referrer?: string;
  em?: number; // timestamp
};

export type Atribuicao = {
  ref: string;
  primeiro: Origem;
  ultimo: Origem;
  criadoEm: number;
};

const CAMPOS_URL = [
  'gclid', 'gbraid', 'wbraid', 'fbclid',
  'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content',
] as const;

const agora = () => Date.now();

const lerArmazenado = (): Atribuicao | null => {
  try {
    const bruto = localStorage.getItem(CHAVE);
    if (!bruto) return null;
    const dado = JSON.parse(bruto) as Atribuicao;
    if (!dado?.ref || !dado?.criadoEm) return null;
    const expirado = agora() - dado.criadoEm > VALIDADE_DIAS * 24 * 60 * 60 * 1000;
    return expirado ? null : dado;
  } catch (e) {
    return null;
  }
};

const gravar = (dado: Atribuicao) => {
  try {
    localStorage.setItem(CHAVE, JSON.stringify(dado));
  } catch (e) {
    // Navegação anônima ou armazenamento bloqueado: seguimos sem persistir.
    // A medição é melhor-esforço e nunca deve quebrar o agendamento do visitante.
  }
};

/** Código curto, legível ao telefone e fácil de digitar no HopeCore. Sem vogais, para não formar palavras. */
const gerarRef = (): string => {
  const alfabeto = '0123456789BCDFGHJKLMNPQRSTVWXZ';
  let saida = '';
  for (let i = 0; i < 6; i++) {
    saida += alfabeto[Math.floor(Math.random() * alfabeto.length)];
  }
  return saida;
};

const lerOrigemDaUrl = (): Origem => {
  const origem: Origem = { em: agora() };
  try {
    const params = new URLSearchParams(window.location.search);
    CAMPOS_URL.forEach((campo) => {
      const valor = params.get(campo);
      if (valor) (origem as Record<string, unknown>)[campo] = valor.slice(0, 200);
    });
    const ref = document.referrer || '';
    // Só registramos o referenciador externo: navegação interna não é uma nova origem.
    if (ref && !ref.includes(window.location.hostname)) {
      origem.referrer = ref.split('?')[0].slice(0, 200);
    }
  } catch (e) {
    // URL malformada não deve impedir o resto.
  }
  return origem;
};

const temSinal = (o: Origem): boolean =>
  CAMPOS_URL.some((c) => !!(o as Record<string, unknown>)[c]) || !!o.referrer;

let memoria: Atribuicao | null = null;

/**
 * Lê a origem da URL e consolida com o que já estava guardado.
 * Chamar uma vez, o mais cedo possível, antes de qualquer link de WhatsApp ser montado.
 */
export const iniciarAtribuicao = (): Atribuicao => {
  if (memoria) return memoria;
  if (typeof window === 'undefined') {
    memoria = { ref: '', primeiro: {}, ultimo: {}, criadoEm: agora() };
    return memoria;
  }

  const daUrl = lerOrigemDaUrl();
  const guardado = lerArmazenado();

  if (!guardado) {
    memoria = { ref: gerarRef(), primeiro: daUrl, ultimo: daUrl, criadoEm: agora() };
    gravar(memoria);
    return memoria;
  }

  // Visitante conhecido: mantém o ref e a primeira origem; atualiza a última só se houver sinal novo.
  memoria = {
    ...guardado,
    ultimo: temSinal(daUrl) ? daUrl : guardado.ultimo,
  };
  if (temSinal(daUrl)) gravar(memoria);
  return memoria;
};

export const atribuicaoAtual = (): Atribuicao => memoria || iniciarAtribuicao();

/** Código curto que identifica este visitante nas conversas e no HopeCore. */
export const codigoOrigem = (): string => atribuicaoAtual().ref;

/** Canal de aquisição em uma palavra, para relatório rápido. */
export const canalDeAquisicao = (): string => {
  const o = atribuicaoAtual().ultimo || {};
  if (o.gclid || o.gbraid || o.wbraid) return 'google-ads';
  if (o.fbclid) return 'meta-ads';
  if (o.utm_source) return String(o.utm_source);
  if (o.referrer) return 'referencia';
  return 'direto';
};

/** Parâmetros enxutos para acompanhar os eventos enviados ao GA4. */
export const parametrosAtribuicao = (): Record<string, string> => {
  const a = atribuicaoAtual();
  const o = a.ultimo || {};
  const saida: Record<string, string> = { ref_origem: a.ref, canal: canalDeAquisicao() };
  if (o.utm_campaign) saida.campanha = String(o.utm_campaign);
  if (o.utm_term) saida.termo = String(o.utm_term);
  if (o.gclid) saida.tem_gclid = 'sim';
  if (o.fbclid) saida.tem_fbclid = 'sim';
  return saida;
};

/**
 * Acrescenta o código de origem à mensagem do WhatsApp.
 * Fica entre colchetes no fim para o visitante entender que é um código de atendimento,
 * e para o administrativo achar de bate-pronto na conversa.
 */
export const comCodigoDeOrigem = (mensagem: string): string => {
  const ref = codigoOrigem();
  if (!ref) return mensagem;
  return `${mensagem}\n\n[atendimento ${ref}]`;
};

/**
 * Resumo da origem, em uma linha, para ser gravado junto com o pedido de agendamento
 * e lido por uma pessoa na tela de pedidos pendentes da Agenda.
 *
 * Exemplos:
 *   "Google Ads · campanha pacientes-palhoca · palavra \"psicologa palhoca\" · pelo site"
 *   "Meta · campanha captacao-dez · pelo link do WhatsApp"
 *   "Busca organica · pelo site"
 *   "Acesso direto · pelo link do WhatsApp"
 *
 * `como` separa os dois caminhos: 'site' = a pessoa escolheu o horário aqui mesmo;
 * 'link' = a equipe combinou pelo WhatsApp e mandou o link da Agenda.
 */
export const resumoDaOrigem = (como: 'site' | 'link'): string => {
  const a = atribuicaoAtual();
  const o = a.ultimo || {};
  const primeiro = a.primeiro || {};
  const canal = canalDeAquisicao();
  const nome: Record<string, string> = {
    'google-ads': 'Google Ads',
    'meta-ads': 'Meta',
    referencia: 'Veio de outro site',
    direto: 'Acesso direto',
  };

  const partes: string[] = [nome[canal] ?? canal];
  const campanha = o.utm_campaign || primeiro.utm_campaign;
  const termo = o.utm_term || primeiro.utm_term;
  if (campanha) partes.push(`campanha ${campanha}`);
  if (termo) partes.push(`palavra "${termo}"`);
  if (!campanha && o.referrer) partes.push(o.referrer.replace(/^https?:\/\//, '').slice(0, 60));
  partes.push(como === 'link' ? 'pelo link do WhatsApp' : 'pelo site');
  if (a.ref) partes.push(`ref ${a.ref}`);
  return partes.join(' · ').slice(0, 300);
};
