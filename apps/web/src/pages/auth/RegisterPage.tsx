import { Link, useNavigate, useSearchParams } from 'react-router';
import { PASSWORD_MIN_LENGTH, registerSchema, type PublicUser } from '@beats/shared';
import { Button } from '../../components/Button';
import { Field, FormError, Input, PasswordInput } from '../../components/Form';
import { useToast } from '../../components/Toast';
import { safeNext, useSetSession } from '../../features/auth/session';
import { api } from '../../lib/api';
import { Seo } from '../../lib/seo';
import { useForm } from '../../lib/useForm';
import { AuthCard, linkStyle } from './AuthCard';

export default function RegisterPage() {
  const [sp] = useSearchParams();
  const navigate = useNavigate();
  const setSession = useSetSession();
  const toast = useToast();
  const form = useForm(registerSchema, { name: '', email: '', password: '' }, async (data) => {
    const { user } = await api.post<{ user: PublicUser }>('/auth/register', data);
    setSession(user);
    toast('Cuenta creada. Te hemos enviado un correo para confirmar tu dirección.');
    navigate(safeNext(sp.get('next'), '/cuenta'), { replace: true });
  });
  return (
    <AuthCard
      title="Crear cuenta"
      lead="Necesitas una cuenta para comprar: ahí guardamos tus licencias y descargas."
      footer={
        <>
          ¿Ya tienes cuenta?{' '}
          <Link to={`/entrar${sp.get('next') ? `?next=${encodeURIComponent(sp.get('next')!)}` : ''}`} style={linkStyle}>
            Inicia sesión
          </Link>
        </>
      }
    >
      <Seo title="Crear cuenta" noindex />
      <form onSubmit={form.handleSubmit} noValidate style={{ display: 'grid', gap: 'var(--s-5)' }}>
        <FormError>{form.formError}</FormError>
        <Field label="Nombre o nombre artístico" error={form.errors.name}>
          <Input autoComplete="name" autoFocus value={form.values.name} onChange={(e) => form.setValue('name', e.target.value)} />
        </Field>
        <Field label="Correo electrónico" error={form.errors.email}>
          <Input type="email" autoComplete="email" value={form.values.email} onChange={(e) => form.setValue('email', e.target.value)} />
        </Field>
        <Field label="Contraseña" error={form.errors.password} hint={`Mínimo ${PASSWORD_MIN_LENGTH} caracteres.`}>
          <PasswordInput autoComplete="new-password" value={form.values.password} onChange={(e) => form.setValue('password', e.target.value)} />
        </Field>
        <Button type="submit" variant="primary" block loading={form.submitting}>
          Crear cuenta
        </Button>
      </form>
    </AuthCard>
  );
}
