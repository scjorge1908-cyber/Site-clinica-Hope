/**
 * Conversões do Google Ads — Clínica Hope (dez/2026)
 *
 * O site já carrega o gtag com a tag do Google Ads, mas até dez/2026 nenhum evento de
 * conversão era disparado: o Google recebia visitas e nunca recebia um resultado. Por isso
 * todas as ações de conversão da conta ficaram para sempre como "Conversões pendentes" e o
 * lance automático não tinha o que otimizar.
 *
 * Este arquivo concentra os identificadores em um só lugar. Enquanto o rótulo estiver vazio,
 * nada é enviado ao Google Ads (o evento continua indo normalmente para o GA4), de modo que
 * uma configuração pela metade nunca vira uma conversão inventada no relatório.
 *
 * Para ligar: no Google Ads, Metas › Conversões, abra a ação desejada, clique em
 * "Configurar tag" › "Instalar a tag manualmente" e copie o valor de send_to, que tem o
 * formato AW-0000000000/AbC-D_efGh12. A parte antes da barra vai em TAG_GOOGLE_ADS e a parte
 * depois da barra vai no rótulo correspondente abaixo.
 */

/** Tag do Google Ads já presente no index.html do site. */
export const TAG_GOOGLE_ADS = 'AW-11335020551';

/**
 * Rótulos das ações de conversão.
 * Vazio = desligado, de propósito. Preencher só com o rótulo real vindo do Google Ads.
 */
export const ROTULOS = {
  /** Visitante abriu a conversa no WhatsApp a partir do site. É o principal sinal de interesse hoje. */
  contatoWhatsApp: '',
  /** Visitante clicou no telefone da clínica. */
  contatoTelefone: '',
  /** Visitante concluiu o agendamento pelo próprio site (convênio com agenda integrada). */
  agendamentoSite: '',
} as const;

export type NomeConversao = keyof typeof ROTULOS;

/**
 * Envia uma conversão ao Google Ads.
 * Silencioso e tolerante a falha: medição nunca pode atrapalhar o agendamento de um paciente.
 */
const jaAvisados = new Set<string>();

/** Avisa no console, uma vez por rótulo, que a conversão está desligada por falta de configuração. */
const avisarUmaVez = (nome: string) => {
  if (jaAvisados.has(nome)) return;
  jaAvisados.add(nome);
  try {
    console.info(`[conversoes] rotulo de "${nome}" ainda nao configurado - nada enviado ao Google Ads.`);
  } catch (e) {}
};

export const enviarConversaoGoogleAds = (
  nome: NomeConversao,
  parametros: Record<string, unknown> = {},
): void => {
  try {
    const rotulo = ROTULOS[nome];
    if (!rotulo) {
      avisarUmaVez(nome);
      return;
    }
    const gtag = (window as unknown as { gtag?: (...a: unknown[]) => void }).gtag;
    if (typeof gtag !== 'function') return;
    gtag('event', 'conversion', {
      send_to: `${TAG_GOOGLE_ADS}/${rotulo}`,
      ...parametros,
    });
  } catch (e) {
    // sem efeito colateral
  }
};
