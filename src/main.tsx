import {StrictMode, lazy, Suspense} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
// /validar só é baixada quando alguém abre esse endereço (site mais leve, 02/12/2026).
const ValidarDeclaracao = lazy(() => import('./ValidarDeclaracao.tsx'));
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* /validar: página pública que confere o código das declarações (Jorge, 03/11/2026) — fora do App */}
    {window.location.pathname.replace(/\/+$/, '').toLowerCase() === '/validar' ? <Suspense fallback={null}><ValidarDeclaracao /></Suspense> : <App />}
  </StrictMode>,
);
