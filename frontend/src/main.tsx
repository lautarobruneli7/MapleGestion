import { lazy, ReactNode, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, HashRouter, Navigate, Route, Routes, useLocation } from 'react-router';
import { AuthProvider, useAuth } from './auth';
import { ClientForm } from './pages/ClientForm';
import { Clients } from './pages/Clients';
import { Dashboard } from './pages/Dashboard';
import { Layout } from './pages/Layout';
import { Login } from './pages/Login';
import { Opportunities } from './pages/Opportunities';
import { OpportunityDetail } from './pages/OpportunityDetail';
import { OpportunityNew } from './pages/OpportunityNew';
import { Orders } from './pages/Orders';
import { Products } from './pages/Products';
import * as C from './pages/catalogs';
import { Commissions } from './pages/comercial/Commissions';
import { Quoter } from './pages/comercial/Quoter';
import { QuoteEmails } from './pages/comercial/QuoteEmails';
import { Stats } from './pages/comercial/Stats';
import { Templates } from './pages/comercial/Templates';
import { PublicQuote } from './pages/PublicQuote';
import { MyWork } from './pages/produccion/MyWork';
import { Planning } from './pages/produccion/Planning';
import { Sessions } from './pages/produccion/Sessions';
import { ItemDetail } from './pages/stock/ItemDetail';
import { Items } from './pages/stock/Items';
import { Requisitions } from './pages/stock/Requisitions';
import { IncidentDetail, Incidents } from './pages/calidad/Incidents';
import { SupplierClaims } from './pages/calidad/SupplierClaims';
import { InvoiceDetail, Invoices } from './pages/expedicion/Invoices';
import { Route as RouteSheet } from './pages/expedicion/Route';
import { Shipments } from './pages/expedicion/Shipments';
import { Audit } from './pages/sistema/Audit';
import { GeneralSettings } from './pages/sistema/GeneralSettings';
import { Notifications } from './pages/sistema/Notifications';
import { Profile } from './pages/sistema/Profile';
import { Users } from './pages/sistema/Users';
import '@fontsource-variable/inter';
import './styles.css';
import { applyInitialTheme } from './theme';

applyInitialTheme();

const DEMO = import.meta.env.VITE_DEMO === 'true';
const DemoBanner = DEMO ? lazy(() => import('./demo/DemoBanner').then((m) => ({ default: m.DemoBanner }))) : null;
// La demo se sirve como estático en GitHub Pages, que no reescribe rutas: ahí se usan URLs con #.
const Router = DEMO ? HashRouter : BrowserRouter;

function Protected({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const loc = useLocation();
  if (loading) return <div className="boot" role="status"><span className="mark">G</span>Cargando…</div>;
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
          {/* Página pública que recibe el cliente por email: no requiere sesión */}
          <Route path="/cotizacion/:token" element={<PublicQuote />} />
          <Route element={<Protected><Layout /></Protected>}>
            <Route path="/inicio" element={<Dashboard />} />
            <Route path="/presupuestos" element={<Opportunities />} />
            <Route path="/presupuestos/nuevo" element={<OpportunityNew />} />
            <Route path="/presupuestos/:id" element={<OpportunityDetail />} />
            <Route path="/ordenes" element={<Orders />} />
            <Route path="/clientes" element={<Clients />} />
            <Route path="/clientes/:id" element={<ClientForm />} />
            <Route path="/productos" element={<Products />} />
            <Route path="/ajustes" element={<Navigate to="/sistema/configuracion" replace />} />
            <Route path="/comercial/cotizador" element={<Quoter />} />
            <Route path="/comercial/plantillas" element={<Templates />} />
            <Route path="/comercial/envios" element={<QuoteEmails />} />
            <Route path="/comercial/comisiones" element={<Commissions />} />
            <Route path="/comercial/estadisticas" element={<Stats />} />
            <Route path="/comercial/formas-de-pago" element={<C.PaymentMethods />} />
            <Route path="/comercial/tipos-cotizacion" element={<C.QuoteTypes />} />
            <Route path="/comercial/motivos-rechazo" element={<C.RejectionReasons />} />
            <Route path="/comercial/comisionistas" element={<C.CommissionAgents />} />
            <Route path="/recursos/sectores" element={<C.Sectors />} />
            <Route path="/recursos/areas" element={<C.Areas />} />
            <Route path="/recursos/maquinas" element={<C.Machines />} />
            <Route path="/recursos/troqueles" element={<C.Dies />} />
            <Route path="/recursos/cilindros" element={<C.Cylinders />} />
            <Route path="/mi-trabajo" element={<MyWork />} />
            <Route path="/produccion/planificacion" element={<Planning />} />
            <Route path="/produccion/sesiones" element={<Sessions />} />
            <Route path="/stock/articulos" element={<Items />} />
            <Route path="/stock/articulos/:id" element={<ItemDetail />} />
            <Route path="/stock/suministros" element={<Requisitions />} />
            <Route path="/stock/depositos" element={<C.Warehouses />} />
            <Route path="/stock/proveedores" element={<C.Suppliers />} />
            <Route path="/calidad/incidentes" element={<Incidents />} />
            <Route path="/calidad/incidentes/:id" element={<IncidentDetail />} />
            <Route path="/calidad/reclamos" element={<SupplierClaims />} />
            <Route path="/expedicion/entregas" element={<Shipments />} />
            <Route path="/expedicion/hoja-de-ruta" element={<RouteSheet />} />
            <Route path="/facturas" element={<Invoices />} />
            <Route path="/facturas/:id" element={<InvoiceDetail />} />
            <Route path="/sistema/perfiles" element={<C.JobProfiles />} />
            <Route path="/sistema/tareas" element={<C.RoutineTasks />} />
            <Route path="/sistema/usuarios" element={<Users />} />
            <Route path="/sistema/configuracion" element={<GeneralSettings />} />
            <Route path="/sistema/auditoria" element={<Audit />} />
            <Route path="/notificaciones" element={<Notifications />} />
            <Route path="/mi-cuenta" element={<Profile />} />
          </Route>
          <Route path="*" element={<Navigate to="/inicio" replace />} />
        </Routes>
      </Router>
    </AuthProvider>
  </StrictMode>,
);
