import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { z } from 'zod';
import { passwordSchema, PASSWORD_MIN_LENGTH } from '@beats/shared';
import { Button, ButtonLink } from '../../components/Button';
import { Alert } from '../../components/Feedback';
import { Field, FormError, Input } from '../../components/Form';
import { useSetSession } from '../../features/auth/session';
import { api } from '../../lib/api';
import { Seo } from '../../lib/seo';
import { useForm } from '../../lib/useForm';
import { AuthCard, linkStyle } from './AuthCard';

const schema = z
  .object({ password: passwordSchema, confirm: z.string() })
  .refine((v) => v.password === v.confirm, { message: 'Las contraseñas no coinciden', path: ['confirm'] });

export default function ResetPasswordPage() {
  const [sp] = useSearchParams();
  const token = sp.get('token') ?? '';
  const setSession = useSetSession();
  const [done, setDone] = useState(false);
  const form = useForm(schema, { password: '', confirm: '' }, async ({ password }) => {
    await api.post('/auth/reset-password', { token, password });
    setSession(null); // el servidor ha cerrado todas las sesiones
    setDone(true);
  });

  if (!token) {
    return (
      <AuthCard title="Enlace no válido">
        <Alert tone="danger">El enlace está incompleto. Solicita uno nuevo.</Alert>
        <ButtonLink to="/recuperar-contrasena" variant="primary" block>
          Solicitar enlace
        </ButtonLink>
      </AuthCard>
    );
  }

  return (
    <AuthCard title="Nueva contraseña" lead="Al cambiarla se cerrarán las sesiones abiertas en otros dispositivos.">
      <Seo title="Nueva contraseña" noindex />
      {done ? (
        <>
          <Alert tone="success">Contraseña actualizada.</Alert>
          <ButtonLink to="/entrar" variant="primary" block>
            Iniciar sesión
          </ButtonLink>
        </>
      ) : (
        <form onSubmit={form.handleSubmit} noValidate style={{ display: 'grid', gap: 'var(--s-5)' }}>
          <FormError>
            {form.formError}{' '}
            {form.formError && (
              <Link to="/recuperar-contrasena" style={linkStyle}>
                Solicitar otro enlace
              </Link>
            )}
          </FormError>
          <Field label="Nueva contraseña" error={form.errors.password} hint={`Mínimo ${PASSWORD_MIN_LENGTH} caracteres.`}>
            <Input type="password" autoComplete="new-password" autoFocus value={form.values.password} onChange={(e) => form.setValue('password', e.target.value)} />
          </Field>
          <Field label="Repite la contraseña" error={form.errors.confirm}>
            <Input type="password" autoComplete="new-password" value={form.values.confirm} onChange={(e) => form.setValue('confirm', e.target.value)} />
          </Field>
          <Button type="submit" variant="primary" block loading={form.submitting}>
            Guardar contraseña
          </Button>
        </form>
      )}
    </AuthCard>
  );
}
