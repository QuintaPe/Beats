import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { changePasswordSchema, updateProfileSchema, PASSWORD_MIN_LENGTH, type PublicUser } from '@beats/shared';
import { Button } from '../components/Button';
import { Alert, Badge } from '../components/Feedback';
import { Field, FormError, Input } from '../components/Form';
import { PageHeader, pageStyles } from '../components/Page';
import { useToast } from '../components/Toast';
import { useLogout, useSession, useSetSession } from '../features/auth/session';
import { LicensesList, OrdersList } from '../features/orders/AccountLibrary';
import tabs from './AccountPage.module.css';
import { api, errorMessage } from '../lib/api';
import { formatDate } from '../lib/format';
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
    <form onSubmit={form.handleSubmit} noValidate className={pageStyles.card} style={{ display: 'grid', gap: 'var(--s-5)' }}>
      <h2 style={{ fontSize: 'var(--fs-xl)' }}>Perfil</h2>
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
    <form onSubmit={form.handleSubmit} noValidate className={pageStyles.card} style={{ display: 'grid', gap: 'var(--s-5)' }}>
      <h2 style={{ fontSize: 'var(--fs-xl)' }}>Contraseña</h2>
      <FormError>{form.formError}</FormError>
      <Field label="Contraseña actual" error={form.errors.currentPassword}>
        <Input type="password" autoComplete="current-password" value={form.values.currentPassword} onChange={(e) => form.setValue('currentPassword', e.target.value)} />
      </Field>
      <Field label="Nueva contraseña" error={form.errors.newPassword} hint={`Mínimo ${PASSWORD_MIN_LENGTH} caracteres.`}>
        <Input type="password" autoComplete="new-password" value={form.values.newPassword} onChange={(e) => form.setValue('newPassword', e.target.value)} />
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
        <span>Confirma tu correo para asegurarte de recibir tus licencias y enlaces de descarga.</span>
        <Button size="sm" onClick={resend} loading={sending}>
          Reenviar correo de confirmación
        </Button>
      </div>
    </Alert>
  );
}

const TABS = [
  { id: 'licencias', label: 'Licencias y descargas' },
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
  const navigate = useNavigate();
  const [sp, setSp] = useSearchParams();
  const tab: TabId = TABS.some((t) => t.id === sp.get('tab')) ? (sp.get('tab') as TabId) : 'licencias';
  const notice = NOTICES[sp.get('aviso') ?? ''];
  const selectTab = (id: TabId) => setSp(id === 'licencias' ? {} : { tab: id }, { replace: true });

  if (!user) return null;
  return (
    <>
      <Seo title="Mi cuenta" noindex />
      <PageHeader
        eyebrow="Mi cuenta"
        title={user.name}
        lead={
          <span style={{ display: 'inline-flex', gap: 'var(--s-3)', alignItems: 'center', flexWrap: 'wrap' }}>
            {user.email}
            {user.emailVerified ? <Badge tone="success">Verificado</Badge> : <Badge tone="info">Sin verificar</Badge>}
            <span style={{ fontSize: 'var(--fs-sm)' }}>· Cliente desde {formatDate(user.createdAt)}</span>
          </span>
        }
        actions={
          <Button
            variant="ghost"
            icon="logout"
            loading={logout.isPending}
            onClick={() => logout.mutate(undefined, { onSettled: () => navigate('/', { replace: true }) })}
          >
            Cerrar sesión
          </Button>
        }
      />
      <div className="container" style={{ display: 'grid', gap: 'var(--s-6)', maxWidth: 860, marginInline: 'auto', paddingBottom: 'var(--s-16)' }}>
        {notice && <Alert tone="info">{notice}</Alert>}
        {!user.emailVerified && <VerificationNotice />}
        <div role="tablist" aria-label="Secciones de la cuenta" className={tabs.tabs}>
          {TABS.map((t) => (
            <button
              key={t.id}
              role="tab"
              id={`tab-${t.id}`}
              aria-selected={tab === t.id}
              aria-controls={`panel-${t.id}`}
              tabIndex={tab === t.id ? 0 : -1}
              className={tabs.tab}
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
        <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} style={{ display: 'grid', gap: 'var(--s-6)' }}>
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
