import { parametrosAtribuicao } from './atribuicao';
import { enviarConversaoGoogleAds } from './conversoes';

declare global {
  interface Window {
    dataLayer: any[];
    fbq: (...args: any[]) => void;
  }
}

const push = (event: object) => {
  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push(event);
};

// ── Cliques medidos direto no Google Analytics (auditoria SEO 08/12/2026) ──
// Todo botão ou link com data-event="nome" envia o evento "nome" ao GA4 do site (G-6P9P4HGR1S),
// sem depender de configuração no Tag Manager. Ex.: inicio_agendamento (Agendar Consulta), contato_whatsapp.
const GA4_ID = 'G-6P9P4HGR1S';
const enviarGa4 = (nome: string, params: Record<string, unknown> = {}) => {
  try {
    const gtag = (window as any).gtag;
    if (typeof gtag === 'function') gtag('event', nome, { send_to: GA4_ID, ...params });
  } catch (e) {}
};
if (typeof document !== 'undefined' && !(window as any).__hopeCliquesMedidos) {
  (window as any).__hopeCliquesMedidos = true;
  document.addEventListener('click', (e) => {
    const alvo = (e.target as Element | null)?.closest?.('[data-event]') as HTMLElement | null;
    // Rastro de navegação (Jorge, 08/12/2026): todo clique em link ou botão vira o evento "clique_site",
    // com o texto clicado, o destino e a página, para saber onde cada visitante clicou.
    const clicavel = (e.target as Element | null)?.closest?.('a, button') as HTMLElement | null;
    if (clicavel && !clicavel.closest('[data-sem-rastro]') && !/^\/(admin|administracao|login)/.test(window.location.pathname)) {
      const texto = (clicavel.getAttribute('aria-label') || clicavel.getAttribute('title') || clicavel.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 60);
      const destino = (clicavel.getAttribute('href') || '').split('?')[0].slice(0, 100);
      if (texto || destino) enviarGa4('clique_site', { texto, destino, botao: clicavel.id || '', pagina: window.location.pathname });
    }
    if (!alvo) return;
    const nome = alvo.getAttribute('data-event');
    if (!nome) return;
    const params = { botao: alvo.id || '', pagina: window.location.pathname };
    enviarGa4(nome, params);
    push({ event: nome, ...params });
  }, true);
}

// ── WhatsApp Click ──────────────────────────────────────
export const trackWhatsAppClick = (source: string = 'floating_button') => {
  const atrib = parametrosAtribuicao();
  push({
    event: 'whatsapp_click',
    event_category: 'contato',
    event_label: source,
    ...atrib,
  });
  enviarGa4('whatsapp_click', { origem: source, pagina: window.location.pathname, ...atrib });
  // Medido, mas de propósito NÃO enviado como conversão ao Google Ads: quem abre o WhatsApp
  // em geral vai tirar uma dúvida. O sucesso é o agendamento enviado (trackAgendamentoConcluido).
  if (typeof window.fbq === 'function') {
    window.fbq('trackCustom', 'WhatsAppClick', { source, ...atrib });
  }
};

// ── Telefone Click ──────────────────────────────────────
export const trackPhoneClick = (source: string = 'page') => {
  const atrib = parametrosAtribuicao();
  push({
    event: 'phone_click',
    event_category: 'contato',
    event_label: source,
    ...atrib,
  });
  enviarGa4('phone_click', { origem: source, pagina: window.location.pathname, ...atrib });
  // Mesma regra do WhatsApp: ligação é contato, não agendamento. Fica só no GA4.
  if (typeof window.fbq === 'function') {
    window.fbq('trackCustom', 'PhoneClick', { source, ...atrib });
  }
};

// ── Formulário Enviado ──────────────────────────────────
export const trackFormSubmit = (formName: string = 'agendamento') => {
  const atrib = parametrosAtribuicao();
  push({
    event: 'form_submit',
    event_category: 'conversao',
    event_label: formName,
    ...atrib,
  });
  enviarGa4('form_submit', { formulario: formName, pagina: window.location.pathname, ...atrib });
  // Este é o formulário de contato da seção "Fale conosco", não o agendamento.
  // A conversão do agendamento sai de trackAgendamentoConcluido, e só de lá.
  if (typeof window.fbq === 'function') {
    window.fbq('track', 'Lead', { content_name: formName, ...atrib });
  }
};

// ── Agendamento iniciado (botão especialista) ───────────
export const trackScheduleClick = (specialistName: string) => {
  push({
    event: 'schedule_click',
    event_category: 'agendamento',
    event_label: specialistName,
  });
  enviarGa4('schedule_click', { especialista: specialistName, pagina: window.location.pathname });
  if (typeof window.fbq === 'function') {
    window.fbq('trackCustom', 'ScheduleClick', { specialist: specialistName });
  }
};

// ── Visualização de Perfil de Especialista ─────────────
export const trackSpecialistProfileView = (specialistName: string, slug: string) => {
  push({
    event: 'view_specialist_profile',
    event_category: 'engajamento',
    event_label: specialistName,
    slug: slug
  });
  if (typeof window.fbq === 'function') {
    window.fbq('trackCustom', 'ViewPerfilEspecialista', { 
      content_name: specialistName, 
      content_category: 'Especialista',
      slug: slug 
    });
  }
};



// ── Agendamento concluído no próprio site ───────────────
/**
 * A conversão que realmente importa: a pessoa escolheu horário, preencheu o cadastro,
 * anexou os documentos e enviou — tudo dentro do site, sem passar pelo WhatsApp.
 *
 * Até dez/2026 este momento não era medido em lugar nenhum. O Google Ads recebia cliques
 * e nunca soube que algum deles virou agendamento, e por isso não tinha como otimizar.
 *
 * Diferente do clique no WhatsApp, aqui não há dúvida sobre a intenção nem necessidade de
 * código de origem: a conversão acontece na página, com o gclid ainda no navegador.
 */
export const trackAgendamentoConcluido = (especialista: string, modo: 'particular' | 'plano') => {
  const atrib = parametrosAtribuicao();
  const dados = { especialista, modo, pagina: window.location.pathname, ...atrib };
  push({ event: 'agendamento_concluido', event_category: 'conversao', event_label: modo, ...dados });
  enviarGa4('agendamento_concluido', dados);
  enviarConversaoGoogleAds('agendamentoSite', dados);
  if (typeof window.fbq === 'function') {
    window.fbq('track', 'Schedule', { content_name: especialista, modo, ...atrib });
  }
};
