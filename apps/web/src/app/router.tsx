import { lazy, type ReactNode } from 'react';
import { createBrowserRouter } from 'react-router';
import { enableViewTransitions } from '../lib/viewTransitions';
import { RedirectIfAuthenticated, RequireAuth } from '../features/auth/session';
import { AdminLayout } from './layouts/AdminLayout';
import { PublicLayout } from './layouts/PublicLayout';
import { RouteError } from './RouteError';

// Cada página es un chunk propio: el visitante del catálogo nunca descarga el panel de administración.
const HomePage = lazy(() => import('../pages/HomePage'));
const CatalogPage = lazy(() => import('../pages/CatalogPage'));
const BeatPage = lazy(() => import('../pages/BeatPage'));
const LicensesPage = lazy(() => import('../pages/LicensesPage'));
const AboutPage = lazy(() => import('../pages/AboutPage'));
const ContactPage = lazy(() => import('../pages/ContactPage'));
const ServicesPage = lazy(() => import('../pages/ServicesPage'));
const ProductsPage = lazy(() => import('../pages/ProductsPage'));
const ProductPage = lazy(() => import('../pages/ProductPage'));
const NotFoundPage = lazy(() => import('../pages/NotFoundPage'));
const LoginPage = lazy(() => import('../pages/auth/LoginPage'));
const RegisterPage = lazy(() => import('../pages/auth/RegisterPage'));
const ForgotPasswordPage = lazy(() => import('../pages/auth/ForgotPasswordPage'));
const ResetPasswordPage = lazy(() => import('../pages/auth/ResetPasswordPage'));
const VerifyEmailPage = lazy(() => import('../pages/auth/VerifyEmailPage'));
const AccountPage = lazy(() => import('../pages/AccountPage'));
const CartPage = lazy(() => import('../pages/CartPage'));
const PurchaseCompletePage = lazy(() => import('../pages/PurchaseCompletePage'));

const DashboardPage = lazy(() => import('../pages/admin/DashboardPage'));
const BeatsListPage = lazy(() => import('../pages/admin/BeatsListPage'));
const NewBeatPage = lazy(() => import('../pages/admin/NewBeatPage'));
const BeatEditPage = lazy(() => import('../pages/admin/BeatEditPage'));
const SalesPage = lazy(() => import('../pages/admin/SalesPage'));
const SaleDetailPage = lazy(() => import('../pages/admin/SaleDetailPage'));
const LicensesAdminPage = lazy(() => import('../pages/admin/LicensesAdminPage'));
const ServicesAdminPage = lazy(() => import('../pages/admin/ServicesAdminPage'));
const ProductsAdminPage = lazy(() => import('../pages/admin/ProductsAdminPage'));
const ProductEditPage = lazy(() => import('../pages/admin/ProductEditPage'));
const TaxonomyPage = lazy(() => import('../pages/admin/TaxonomyPage'));
const MessagesPage = lazy(() => import('../pages/admin/MessagesPage'));
const MessageDetailPage = lazy(() => import('../pages/admin/MessageDetailPage'));
const UsersPage = lazy(() => import('../pages/admin/UsersPage'));
const EmailsPage = lazy(() => import('../pages/admin/EmailsPage'));
const SettingsPage = lazy(() => import('../pages/admin/SettingsPage'));

const guest = (el: ReactNode) => <RedirectIfAuthenticated>{el}</RedirectIfAuthenticated>;

/** Rutas públicas. Las URLs de correo (verificar, restablecer) las genera también la API: mantener sincronizadas. */
export const router = createBrowserRouter([
  {
    element: <PublicLayout />,
    errorElement: <RouteError />,
    children: [
      {
        errorElement: <RouteError />,
        children: [
          { index: true, element: <HomePage /> },
          { path: 'servicios-online', element: <ServicesPage key="online" category="online" /> },
          { path: 'estudio', element: <ServicesPage key="studio" category="studio" /> },
          { path: 'productos', element: <ProductsPage /> },
          { path: 'productos/:slug', element: <ProductPage /> },
          { path: 'beats', element: <CatalogPage /> },
          { path: 'beats/:slug', element: <BeatPage /> },
          { path: 'licencias', element: <LicensesPage /> },
          { path: 'sobre-nosotros', element: <AboutPage /> },
          { path: 'contacto', element: <ContactPage /> },
          { path: 'entrar', element: guest(<LoginPage />) },
          { path: 'registro', element: guest(<RegisterPage />) },
          { path: 'recuperar-contrasena', element: <ForgotPasswordPage /> },
          { path: 'restablecer-contrasena', element: <ResetPasswordPage /> },
          { path: 'verificar-email', element: <VerifyEmailPage /> },
          { path: 'carrito', element: <CartPage /> },
          {
            // URL de retorno de Stripe (la genera la API: mantener sincronizada).
            path: 'compra/completada',
            element: (
              <RequireAuth>
                <PurchaseCompletePage />
              </RequireAuth>
            ),
          },
          {
            path: 'cuenta',
            element: (
              <RequireAuth>
                <AccountPage />
              </RequireAuth>
            ),
          },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
  {
    path: 'admin',
    element: (
      <RequireAuth role="admin">
        <AdminLayout />
      </RequireAuth>
    ),
    errorElement: <RouteError />,
    children: [
      {
        errorElement: <RouteError />,
        children: [
          { index: true, element: <DashboardPage /> },
          { path: 'beats', element: <BeatsListPage /> },
          { path: 'beats/nuevo', element: <NewBeatPage /> },
          { path: 'beats/:id', element: <BeatEditPage /> },
          { path: 'ventas', element: <SalesPage /> },
          { path: 'ventas/:id', element: <SaleDetailPage /> },
          { path: 'licencias', element: <LicensesAdminPage /> },
          { path: 'servicios', element: <ServicesAdminPage /> },
          { path: 'productos', element: <ProductsAdminPage /> },
          { path: 'productos/:id', element: <ProductEditPage /> },
          { path: 'generos', element: <TaxonomyPage /> },
          { path: 'mensajes', element: <MessagesPage /> },
          { path: 'mensajes/:id', element: <MessageDetailPage /> },
          { path: 'usuarios', element: <UsersPage /> },
          { path: 'correos', element: <EmailsPage /> },
          { path: 'ajustes', element: <SettingsPage /> },
        ],
      },
    ],
  },
]);

// Transición suave entre páginas (View Transitions del navegador).
enableViewTransitions(router);
