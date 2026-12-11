import { lazy, ReactNode, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, HashRouter, Navigate, Route, Routes, useLocation } from 'react-router';
import { AuthProvider, useAuth } from './auth';
import { ClientForm } from './pages/ClientForm';
import { Clients } from './pages/Clients';
import { Layout } from './pages/Layout';
import { Login } from './pages/Login';
import { Opportunities } from './pages/Opportunities';
import { OpportunityDetail } from './pages/OpportunityDetail';
import { OpportunityNew } from './pages/OpportunityNew';
import { Orders } from './pages/Orders';
import { Products } from './pages/Products';
import { Settings } from './pages/Settings';
import './styles.css';

const DEMO = import.meta.env.VITE_DEMO === 'true';
const DemoBanner = DEMO ? lazy(() => import('./demo/DemoBanner').then((m) => ({ default: m.DemoBanner }))) : null;
// La demo se sirve como estático en GitHub Pages, que no reescribe rutas: ahí se usan URLs con #.
const Router = DEMO ? HashRouter : BrowserRouter;

function Protected({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const loc = useLocation();
  if (loading) return <p>Cargando…</p>;
  if (!user) return <Navigate to={`/login?continue=${encodeURIComponent(loc.pathname)}`} replace />;
  return <>{children}</>;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {DemoBanner && <Suspense><DemoBanner /></Suspense>}
    <AuthProvider>
      <Router>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route element={<Protected><Layout /></Protected>}>
            <Route path="/presupuestos" element={<Opportunities />} />
            <Route path="/presupuestos/nuevo" element={<OpportunityNew />} />
            <Route path="/presupuestos/:id" element={<OpportunityDetail />} />
            <Route path="/ordenes" element={<Orders />} />
            <Route path="/clientes" element={<Clients />} />
            <Route path="/clientes/:id" element={<ClientForm />} />
            <Route path="/productos" element={<Products />} />
            <Route path="/ajustes" element={<Settings />} />
          </Route>
          <Route path="*" element={<Navigate to="/presupuestos" replace />} />
        </Routes>
      </Router>
    </AuthProvider>
  </StrictMode>,
);
