// Página do link de agendamento (Jorge, 10/12/2026).
//
// A equipe combina o horário pelo WhatsApp e manda um link gerado na Agenda do HopeCore.
// Antes esse link abria em hopecore.com.br; agora abre aqui, no site da clínica. Duas razões:
// o paciente confia num endereço que acabou de visitar, e a origem dele (Google, Meta, busca)
// fica guardada no navegador por domínio — voltando ao mesmo domínio, ela se reencontra sozinha
// e viaja junto com o agendamento, sem ninguém anotar nada.
//
// O formulário é o mesmo do agendamento pelo site; a diferença é que o horário já está reservado
// pela equipe, então aqui não se reserva nada: só se confere se o link ainda vale.
import { AgendamentoSite } from './components/AgendamentoSite';

/** Mesmo formato conferido pelo HopeCore: <nome-dia-hora>-<código>. */
const CAMINHO_VALIDO = /^[a-z0-9-]{1,80}-[A-Za-z0-9]{16,40}$/;

export function caminhoDaUrl(pathname: string): string {
  const m = /^\/agendamento\/([^/?#]+)\/?$/.exec(pathname);
  const c = m ? decodeURIComponent(m[1]) : '';
  return CAMINHO_VALIDO.test(c) ? c : '';
}

export default function PaginaAgendamento() {
  const caminho = caminhoDaUrl(window.location.pathname);
  const sair = () => { window.location.href = '/'; };

  if (!caminho) {
    return (
      <main className="min-h-screen bg-[#f6f8fb] flex items-center justify-center p-6">
        <section className="bg-white rounded-3xl p-8 max-w-md text-center shadow-sm">
          <h1 className="text-xl font-black text-[#0f3d63]">Link inválido</h1>
          <p className="mt-3 text-gray-600">Confira se o endereço foi copiado por inteiro, ou peça um novo link à nossa equipe.</p>
          <a href="/" className="inline-block mt-6 px-6 py-3 rounded-2xl bg-[#0f3d63] text-white font-bold">Ir para o site</a>
        </section>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#f6f8fb]">
      <AgendamentoSite linkPronto={caminho} slug="" especialista="" dia="" hora="" planoSite="" onFechar={sair} />
    </main>
  );
}
