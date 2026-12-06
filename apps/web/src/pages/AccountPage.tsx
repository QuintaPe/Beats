import { useState } from 'react';
import { useNavigate } from 'react-router';
import { changePasswordSchema, updateProfileSchema, PASSWORD_MIN_LENGTH, type PublicUser } from '@beats/shared';
import { Button } from '../components/Button';
import { Alert, Badge } from '../components/Feedback';
import { Field, FormError, Input } from '../components/Form';
import { PageHeader, pageStyles } from '../components/Page';
import { useToast } from '../components/Toast';
import { useLogout, useSession, useSetSession } from '../features/auth/session';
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

export default function AccountPage() {
  const { data: user } = useSession();
  const logout = useLogout();
  const navigate = useNavigate();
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
      <div className="container" style={{ display: 'grid', gap: 'var(--s-6)', maxWidth: 760, marginInline: 'auto' }}>
        {!user.emailVerified && <VerificationNotice />}
        <ProfileForm user={user} />
        <PasswordForm />
      </div>
    </>
  );
}
