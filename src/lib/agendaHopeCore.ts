// Agenda do site lida direto do HopeCore (decisão do Jorge, 21/10/2026).
// O site NÃO lê mais a planilha das psicólogas (link do Apps Script). O HopeCore publica, para cada psicóloga marcada
// com "Agenda no site" no Cadastro profissional, só os horários LIVRES (dia, período e hora — nenhum dado de paciente).
// Agendou, deu alta, reservou ou liberou no HopeCore → o site muda na hora (tempo real).
import { useEffect, useState } from 'react';
// Site mais leve (02/12/2026): a biblioteca do Supabase é baixada logo depois que a página aparece, não antes.
import type { SupabaseClient } from '@supabase/supabase-js';
import type { EmAgendamento, Specialist } from '../types';

// Endereço e chave PÚBLICA do HopeCore (chave publicável: só lê o que o banco libera para o público).
export const HOPECORE_URL = 'https://wqktlmcsfytfwquungey.supabase.co';
export const HOPECORE_CHAVE_PUBLICA = 'sb_publishable_UdfP24ZCPtRfXJ57ZJWARQ_rVGhyXkn';

export type Horarios = NonNullable<Specialist['schedule']>;
export type AgendaPublica = { slug: string; nome: string; horarios: Horarios; atualizado_em: string; em_agendamento?: EmAgendamento[] };
export type EstadoAgenda = { carregada: boolean; erro: string | null; porSlug: Record<string, AgendaPublica> };

let cliente: SupabaseClient | null = null;
const supabase = async (): Promise<SupabaseClient> => {
  if (!cliente) {
    const { createClient } = await import('@supabase/supabase-js');
    cliente ??= createClient(HOPECORE_URL, HOPECORE_CHAVE_PUBLICA, { auth: { persistSession: false, autoRefreshToken: false } });
  }
  return cliente;
};

const normalizar = (s: string) =>
  (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Acha a agenda publicada de uma especialista do site: pelo endereço (slug) e, se não houver, pelo nome. */
export function agendaDe(spec: Pick<Specialist, 'slug' | 'name'>, porSlug: Record<string, AgendaPublica>): AgendaPublica | null {
  const slug = (spec.slug || '').trim().toLowerCase();
  if (slug && porSlug[slug]) return porSlug[slug];
  const nome = normalizar(spec.name);
  if (!nome) return null;
  const lista = Object.values(porSlug);
  return lista.find((a) => normalizar(a.nome) === nome)
    ?? lista.find((a) => { const n = normalizar(a.nome); return n.startsWith(nome + ' ') || nome.startsWith(n + ' '); })
    ?? null;
}

/** Especialista com a agenda do HopeCore. Sem "Agenda no site" marcada: sem horários no site. */
export function comAgendaHopeCore(spec: Specialist, estado: EstadoAgenda): Specialist {
  const a = estado.carregada ? agendaDe(spec, estado.porSlug) : null;
  // Agendamento pelo site (03/11/2026): horários travados por quem está preenchendo agora (só os que ainda valem)
  const agora = Date.now();
  const emAgendamento = (a?.em_agendamento ?? []).filter((e) => !e.ate || new Date(e.ate).getTime() > agora);
  return { ...spec, schedule: a?.horarios ?? {}, lastSync: a?.atualizado_em ?? spec.lastSync, agendaHopeCore: !!a, emAgendamento, agendaSlug: a?.slug };
}

/** Lê os horários livres do HopeCore e acompanha as mudanças em tempo real. */
export function useAgendaHopeCore(): EstadoAgenda {
  const [estado, setEstado] = useState<EstadoAgenda>({ carregada: false, erro: null, porSlug: {} });
  const [relerEm, setRelerEm] = useState(0);

  useEffect(() => {
    let ativo = true;
    let db: SupabaseClient | null = null;
    let canal: ReturnType<SupabaseClient['channel']> | null = null;

    const ler = async () => {
      if (!db) return;
      const { data, error } = await db.rpc('site_agenda_ler');
      if (!ativo) return;
      if (error) {
        console.warn('[Agenda HopeCore] não foi possível ler os horários:', error.message);
        setEstado((e) => ({ ...e, carregada: true, erro: error.message }));
        return;
      }
      const porSlug: Record<string, AgendaPublica> = {};
      for (const a of (data ?? []) as AgendaPublica[]) porSlug[a.slug.toLowerCase()] = a;
      setEstado({ carregada: true, erro: null, porSlug });
    };
    const conectar = async () => {
    try {
      db = await supabase();
    } catch (e) {
      // Sem internet ao baixar a biblioteca: mesma reação de quando a leitura falha.
      if (ativo) setEstado((st) => ({ ...st, carregada: true, erro: e instanceof Error ? e.message : String(e) }));
      return;
    }
    if (!ativo) return;
    void ler();

    canal = db
      .channel(`site-agenda-publica-${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'site_agenda_publica' }, (msg) => {
        const novo = msg.new as (AgendaPublica & { publicado?: boolean }) | null;
        if (!novo || !novo.slug) return;
        setEstado((e) => {
          const porSlug = { ...e.porSlug };
          if (novo.publicado === false) delete porSlug[novo.slug.toLowerCase()];
          else porSlug[novo.slug.toLowerCase()] = { slug: novo.slug, nome: novo.nome, horarios: novo.horarios ?? {}, atualizado_em: novo.atualizado_em, em_agendamento: novo.em_agendamento ?? [] };
          return { ...e, porSlug };
        });
      })
      .subscribe((status) => {
        // Voltou a conexão (celular saiu do modo econômico, troca de rede): relê tudo para não perder mudanças.
        if (status === 'SUBSCRIBED') void ler();
      });
    };
    void conectar();

    // Ao voltar para a aba, relê (a leitura também atualiza o que depende da data: reserva que venceu etc.)
    const aoVoltar = () => { if (document.visibilityState === 'visible') void ler(); };
    document.addEventListener('visibilitychange', aoVoltar);

    return () => {
      ativo = false;
      document.removeEventListener('visibilitychange', aoVoltar);
      if (db && canal) void db.removeChannel(canal);
    };
  }, [relerEm]);

  // Quando a trava de 20 min de alguém vence, relê para o horário voltar como livre (sem esperar outra mudança).
  useEffect(() => {
    const agora = Date.now();
    const fins = (Object.values(estado.porSlug) as AgendaPublica[]).flatMap((a) => (a.em_agendamento ?? []).map((e) => (e.ate ? new Date(e.ate).getTime() : 0)))
      .filter((t) => t > agora);
    if (!fins.length) return;
    const t = setTimeout(() => setRelerEm((x) => x + 1), Math.min(...fins) - agora + 1500);
    return () => clearTimeout(t);
  }, [estado.porSlug]);

  return estado;
}
