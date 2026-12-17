// A lista de psicólogas do site passa a vir do HopeCore (decisão do Jorge, 17/12/2026).
// Antes havia dois cadastros: o do HopeCore e uma cópia no Firestore. Aprovar e ativar uma psicóloga no
// HopeCore não a fazia aparecer aqui, e trocar foto ou texto exigia fazer a mesma coisa duas vezes.
// Agora o HopeCore é a fonte única: ligou "Exibir no site" lá, aparece aqui em até um minuto.
// Os horários continuam como estão, por outro caminho (ver agendaHopeCore.ts) — nada aqui mexe neles.
// Contrato: hope-core/docs/site/ESPECIALISTAS-DO-HOPECORE.md
import type { AgeGroup, InsurancePlan, Specialist } from '../types';

export const HOPECORE_ESPECIALISTAS_URL = 'https://www.hopecore.com.br/api/site/especialistas';

type EspecialistaHopeCore = {
  id: string;
  slug?: string | null;
  name?: string | null;
  crp?: string | null;
  spec?: string | null;
  desc?: string | null;
  tags?: string[] | null;
  ageGroups?: string[] | null;
  insurancePlans?: string[] | null;
  instagram?: string | null;
  facebook?: string | null;
  img?: string | null;
  order?: number | null;
};

type RespostaHopeCore = { ok?: boolean; total?: number; atualizado_em?: string; especialistas?: EspecialistaHopeCore[] };

/** Texto sem acento, minúsculo e sem pontuação — para comparar nome de convênio vindo de fontes diferentes. */
const normalizar = (s: string) =>
  (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/**
 * A psicóloga atende este convênio?
 * O HopeCore manda os convênios pelo **nome**; o cadastro antigo do Firestore mandava pelos **ids** da
 * coleção `insurance_plans`. Aceitar os dois deixa o site funcionando com qualquer uma das fontes.
 */
export function atendeConvenio(spec: Pick<Specialist, 'insurancePlans'>, plan: Pick<InsurancePlan, 'id' | 'name'>): boolean {
  if (!spec.insurancePlans) return true; // sem lista = atende todos (comportamento antigo)
  return spec.insurancePlans.some((v) => v === plan.id || normalizar(v) === normalizar(plan.name || ''));
}

function paraSpecialist(e: EspecialistaHopeCore): Specialist {
  return {
    id: e.id,
    slug: (e.slug || '').trim() || undefined,
    name: e.name || '',
    crp: e.crp || '',
    spec: e.spec || '',
    desc: e.desc || '',
    img: e.img || '',
    tags: e.tags ?? [],
    ageGroups: (e.ageGroups ?? []) as AgeGroup[],
    insurancePlans: e.insurancePlans ?? undefined,
    instagram: e.instagram || undefined,
    // Resquícios da sincronização antiga com a planilha: o HopeCore não manda e o site não usa mais.
    shifts: [],
  };
}

/**
 * Lê a lista publicada pelo HopeCore, já na ordem de exibição.
 * Devolve `null` quando não dá para ler (rota fora do ar, rede, resposta estranha) — aí quem chamou
 * continua com o cadastro antigo do Firestore, para o site nunca ficar sem psicólogas.
 */
export async function lerEspecialistasHopeCore(): Promise<Specialist[] | null> {
  try {
    const r = await fetch(HOPECORE_ESPECIALISTAS_URL, { headers: { Accept: 'application/json' } });
    if (!r.ok) {
      console.warn(`[Especialistas HopeCore] HTTP ${r.status} — usando o cadastro antigo.`);
      return null;
    }
    const corpo = (await r.json()) as RespostaHopeCore;
    const lista = corpo?.especialistas;
    if (!Array.isArray(lista) || lista.length === 0) {
      console.warn('[Especialistas HopeCore] resposta sem especialistas — usando o cadastro antigo.');
      return null;
    }
    return lista.filter((e) => e && e.id).map(paraSpecialist);
  } catch (e) {
    console.warn('[Especialistas HopeCore] não foi possível ler:', e instanceof Error ? e.message : e);
    return null;
  }
}
