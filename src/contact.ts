import { comCodigoDeOrigem } from './atribuicao';

/**
 * Centralized clinic contact information.
 *
 * To change the WhatsApp number in the future, edit only WHATSAPP_NUMBER below.
 * Store WhatsApp in international format, digits only: country code + area code + number.
 */
export const WHATSAPP_NUMBER = '5548991266921';

export const WHATSAPP_URL = `https://wa.me/${WHATSAPP_NUMBER}`;

export const WHATSAPP_DISPLAY_NUMBER = '(48) 9 9126-6921';

/**
 * Monta o link do WhatsApp com a mensagem e o código de origem do visitante.
 *
 * Use esta função em vez de concatenar WHATSAPP_URL na mão: é o código de origem que
 * permite ligar a conversa à campanha que pagou pelo clique. Sem ele, o contato chega
 * sem rastro e a verba de anúncio vira chute.
 */
export const linkWhatsApp = (mensagem: string, numero: string = WHATSAPP_NUMBER): string => {
  const texto = comCodigoDeOrigem(mensagem);
  return `https://wa.me/${numero}?text=${encodeURIComponent(texto)}`;
};
