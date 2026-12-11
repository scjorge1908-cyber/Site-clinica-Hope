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
  /**
   * ÚNICA conversão da conta: a pessoa escolheu horário, preencheu o cadastro, anexou os
   * documentos e enviou — particular ou por plano de saúde, os dois contam como sucesso.
   *
   * Regra do Jorge (10/12/2026): clique no WhatsApp NÃO é conversão. Quem clica no WhatsApp
   * costuma estar tirando dúvida; quem manda os dados é que está agendando. Contar o clique
   * como sucesso ensinaria o lance automático a comprar quem pergunta e não agenda — e seria
   * repetir, com números bonitos, o problema que deixou esta conta sem medição nenhuma.
   *
   * Os cliques em WhatsApp e telefone continuam medidos no GA4, para acompanhar volume e
   * entender o funil. Eles só não entram como resultado que guia o dinheiro.
   */
  agendamentoSite: 'bIhzCNeblModEIfg-pwq',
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
