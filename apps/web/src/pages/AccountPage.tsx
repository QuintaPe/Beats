import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { changePasswordSchema, updateProfileSchema, PASSWORD_MIN_LENGTH, type PublicUser } from '@beats/shared';
import { Button } from '../components/Button';
import { Alert } from '../components/Feedback';
import { Icon } from '../components/Icon';
import { Field, FormError, Input, PasswordInput } from '../components/Form';
import { useToast } from '../components/Toast';
import { useLogout, useSession, useSetSession } from '../features/auth/session';
import { LicensesList, OrdersList } from '../features/orders/AccountLibrary';
import { useMyLicenses, useMyOrders } from '../features/cart/api';
import a from './AccountPage.module.css';
import { api, errorMessage } from '../lib/api';
import { formatDate, formatMoney } from '../lib/format';
import { Seo } from '../lib/seo';
import { useForm } from '../lib/useForm';

function ProfileForm({ user }: { user: PublicUser }) {
  const setSession = useSetSession();
  const toast = useToast();
  const form = useForm(updateProfileSchema, { name: user.name }, async (data) => {
    const res = await api.patch<{ user: PublicUser }>('/account/profile', data);
    setSession(res.user);
    toast('Perfil actualizado');
  });
  return (
    <form onSubmit={form.handleSubmit} noValidate className={a.panel}>
      <h2 className={a.panelTitle}>Perfil</h2>
      <FormError>{form.formError}</FormError>
      <Field label="Nombre o nombre artístico" error={form.errors.name}>
        <Input autoComplete="name" value={form.values.name} onChange={(e) => form.setValue('name', e.target.value)} />
      </Field>
      <Field label="Correo electrónico" hint="El correo de la cuenta no se puede cambiar desde aquí.">
        <Input type="email" value={user.email} disabled readOnly />
      </Field>
      <div>
        <Button type="submit" variant="primary" loading={form.submitting}>
          Guardar cambios
        </Button>
      </div>
    </form>
  );
}

function PasswordForm() {
  const toast = useToast();
  const form = useForm(changePasswordSchema, { currentPassword: '', newPassword: '' }, async (data) => {
    await api.post('/account/password', data);
    form.setValues({ currentPassword: '', newPassword: '' });
    toast('Contraseña actualizada. Se han cerrado tus otras sesiones.');
  });
  return (
    <form onSubmit={form.handleSubmit} noValidate className={a.panel}>
      <h2 className={a.panelTitle}>Contraseña</h2>
      <FormError>{form.formError}</FormError>
      <Field label="Contraseña actual" error={form.errors.currentPassword}>
        <PasswordInput
          autoComplete="current-password"
          value={form.values.currentPassword}
          onChange={(e) => form.setValue('currentPassword', e.target.value)}
        />
      </Field>
      <Field label="Nueva contraseña" error={form.errors.newPassword} hint={`Mínimo ${PASSWORD_MIN_LENGTH} caracteres.`}>
        <PasswordInput autoComplete="new-password" value={form.values.newPassword} onChange={(e) => form.setValue('newPassword', e.target.value)} />
      </Field>
      <div>
        <Button type="submit" variant="secondary" loading={form.submitting}>
          Cambiar contraseña
        </Button>
      </div>
    </form>
  );
}

function VerificationNotice() {
  const toast = useToast();
  const [sending, setSending] = useState(false);
  const resend = async () => {
    setSending(true);
    try {
      const res = await api.post<{ message: string }>('/auth/resend-verification');
      toast(res.message);
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setSending(false);
    }
  };
  return (
    <Alert tone="info">
      <div style={{ display: 'grid', gap: 'var(--s-3)', justifyItems: 'start' }}>
        <span>Confirma tu correo para asegurarte de recibir tus compras y enlaces de descarga.</span>
        <Button size="sm" onClick={resend} loading={sending}>
          Reenviar correo de confirmación
        </Button>
      </div>
    </Alert>
  );
}

/** Cifras de la cabecera: compras activas, pedidos pagados y lo invertido (solo desde la primera compra). */
function AccountStats() {
  const licenses = useMyLicenses();
  const orders = useMyOrders();
  if (!licenses.data || !orders.data) return null;
  const paid = orders.data.filter((o) => o.status === 'paid');
  if (paid.length === 0) return null;
  const spent = paid.reduce((sum, o) => sum + o.totalCents, 0);
  const stats = [
    { value: String(licenses.data.filter((g) => g.status === 'active').length), label: 'Compras' },
    { value: String(paid.length), label: 'Pedidos' },
    { value: formatMoney(spent, paid[0]?.currency ?? 'EUR'), label: 'Invertido en tu música' },
  ];
  return (
    <dl className={a.stats}>
      {stats.map((st) => (
        <div key={st.label}>
          <dt>{st.label}</dt>
          <dd className="tnum">{st.value}</dd>
        </div>
      ))}
    </dl>
  );
}

const TABS = [
  { id: 'licencias', label: 'Compras y descargas' },
  { id: 'pedidos', label: 'Pedidos' },
  { id: 'perfil', label: 'Perfil' },
] as const;
type TabId = (typeof TABS)[number]['id'];

/** Avisos con los que la API redirige aquí (enlaces de descarga caducados o licencias anuladas). */
const NOTICES: Record<string, string> = {
  'enlace-caducado': 'Ese enlace de descarga ha caducado (duran 7 días). Puedes descargar tus archivos desde aquí cuando quieras.',
  'licencia-revocada': 'Esa licencia se anuló por un reembolso o una disputa del pago, así que sus archivos ya no están disponibles.',
};

export default function AccountPage() {
  const { data: user } = useSession();
  const logout = useLogout();
  const [sp, setSp] = useSearchParams();
  const tab: TabId = TABS.some((t) => t.id === sp.get('tab')) ? (sp.get('tab') as TabId) : 'licencias';
  const notice = NOTICES[sp.get('aviso') ?? ''];
  const selectTab = (id: TabId) => setSp(id === 'licencias' ? {} : { tab: id }, { replace: true });

  if (!user) return null;
  return (
    <>
      <Seo title="Mi cuenta" noindex />
      <section className={a.hero} aria-labelledby="cuenta-titulo">
        <div className={`container ${a.heroGrid}`}>
          <div className={a.heroMain}>
            <p className={a.kicker}>Tu cuenta</p>
            <h1 id="cuenta-titulo" className={a.title}>
              {user.name}
            </h1>
            <p className={a.who}>
              <span>{user.email}</span>
              {user.emailVerified ? (
                <span className={a.verified}>
                  <Icon name="check" size={14} aria-hidden="true" /> Verificado
                </span>
              ) : (
                <span className={a.unverified}>Sin verificar</span>
              )}
              <span className={a.since}>Cliente desde {formatDate(user.createdAt)}</span>
            </p>
          </div>
          <div className={a.heroSide}>
            <AccountStats />
            <Button variant="ghost" size="sm" icon="logout" loading={logout.isPending} onClick={() => logout.mutate()}>
              Cerrar sesión
            </Button>
          </div>
        </div>
      </section>
      <div className={`container ${a.content}`}>
        {notice && <Alert tone="info">{notice}</Alert>}
        {!user.emailVerified && <VerificationNotice />}
        <div role="tablist" aria-label="Secciones de la cuenta" className={a.tabs}>
          {TABS.map((t) => (
            <button
              key={t.id}
              role="tab"
              id={`tab-${t.id}`}
              aria-selected={tab === t.id}
              aria-controls={`panel-${t.id}`}
              tabIndex={tab === t.id ? 0 : -1}
              className={a.tab}
              onClick={() => selectTab(t.id)}
              onKeyDown={(e) => {
                if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
                const i = TABS.findIndex((x) => x.id === tab);
                const next = TABS[(i + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length]!;
                selectTab(next.id);
                document.getElementById(`tab-${next.id}`)?.focus();
              }}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className={tab === 'perfil' ? a.profileGrid : a.panelBody}>
          {tab === 'licencias' && <LicensesList />}
          {tab === 'pedidos' && <OrdersList />}
          {tab === 'perfil' && (
            <>
              <ProfileForm user={user} />
              <PasswordForm />
            </>
          )}
        </div>
      </div>
    </>
  );
}
