import { Link, useNavigate, useSearchParams } from 'react-router';
import { loginSchema, type PublicUser } from '@beats/shared';
import { Button } from '../../components/Button';
import { Field, FormError, Input, PasswordInput } from '../../components/Form';
import { safeNext, useSetSession } from '../../features/auth/session';
import { api } from '../../lib/api';
import { Seo } from '../../lib/seo';
import { useForm } from '../../lib/useForm';
import { AuthCard, linkStyle } from './AuthCard';

export default function LoginPage() {
  const [sp] = useSearchParams();
  const navigate = useNavigate();
  const setSession = useSetSession();
  const form = useForm(loginSchema, { email: '', password: '' }, async (data) => {
    const { user } = await api.post<{ user: PublicUser }>('/auth/login', data);
    setSession(user);
    navigate(safeNext(sp.get('next'), user.role === 'admin' ? '/admin' : '/cuenta'), { replace: true });
  });
  return (
    <AuthCard
      title="Iniciar sesión"
      lead="Accede a tus compras, licencias y descargas."
      footer={
        <>
          ¿No tienes cuenta?{' '}
          <Link to={`/registro${sp.get('next') ? `?next=${encodeURIComponent(sp.get('next')!)}` : ''}`} style={linkStyle}>
            Regístrate
          </Link>
        </>
      }
    >
      <Seo title="Iniciar sesión" noindex />
      <form onSubmit={form.handleSubmit} noValidate style={{ display: 'grid', gap: 'var(--s-5)' }}>
        <FormError>{form.formError}</FormError>
        <Field label="Correo electrónico" error={form.errors.email}>
          <Input type="email" autoComplete="email" autoFocus value={form.values.email} onChange={(e) => form.setValue('email', e.target.value)} />
        </Field>
        <Field
          label="Contraseña"
          error={form.errors.password}
          hint={
            <Link to="/recuperar-contrasena" style={linkStyle}>
              ¿Has olvidado tu contraseña?
            </Link>
          }
        >
          <PasswordInput autoComplete="current-password" value={form.values.password} onChange={(e) => form.setValue('password', e.target.value)} />
        </Field>
        <Button type="submit" variant="primary" block loading={form.submitting}>
          Entrar
        </Button>
      </form>
    </AuthCard>
  );
}
