import {StrictMode, Suspense, lazy} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
const ValidarDeclaracao = lazy(() => import('./ValidarDeclaracao.tsx'));
// /agendamento/<caminho>: link que a equipe manda pelo WhatsApp (Jorge, 10/12/2026) — fora do App.
const PaginaAgendamento = lazy(() => import('./PaginaAgendamento.tsx'));
import './index.css';
import { iniciarAtribuicao } from './atribuicao';

// Lê a origem do visitante (gclid do Google, fbclid da Meta, utm_*) antes de qualquer tela montar:
// os links de WhatsApp são construídos durante a renderização e precisam do código já disponível.
iniciarAtribuicao();

// Guarda a página pronta (gerada na publicação) para o App mostrá-la enquanto os dados carregam,
// em vez de trocar o conteúdo por uma tela de espera (auditoria SEO 08/12/2026).
(window as any).__HOPE_SSR__ = document.getElementById('root')?.innerHTML || '';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* /validar: página pública que confere o código das declarações (Jorge, 03/11/2026) — fora do App */}
    {window.location.pathname.replace(/\/+$/, '').toLowerCase() === '/validar'
      ? <Suspense fallback={null}><ValidarDeclaracao /></Suspense>
      : /^\/agendamento(\/|$)/.test(window.location.pathname.replace(/\/+$/, '') || '/')
        ? <Suspense fallback={null}><PaginaAgendamento /></Suspense>
        : <App />}
  </StrictMode>,
);
