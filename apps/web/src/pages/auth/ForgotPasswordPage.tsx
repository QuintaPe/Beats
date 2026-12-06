import { useState } from 'react';
import { Link } from 'react-router';
import { forgotPasswordSchema } from '@beats/shared';
import { Button } from '../../components/Button';
import { Alert } from '../../components/Feedback';
import { Field, FormError, Input } from '../../components/Form';
import { api } from '../../lib/api';
import { Seo } from '../../lib/seo';
import { useForm } from '../../lib/useForm';
import { AuthCard, linkStyle } from './AuthCard';

export default function ForgotPasswordPage() {
  const [done, setDone] = useState<string | null>(null);
  const form = useForm(forgotPasswordSchema, { email: '' }, async (data) => {
    const res = await api.post<{ message: string }>('/auth/forgot-password', data);
    setDone(res.message);
  });
  return (
    <AuthCard
      title="Recuperar contraseña"
      lead="Te enviaremos un enlace para elegir una nueva contraseña."
      footer={
        <Link to="/entrar" style={linkStyle}>
          Volver a iniciar sesión
        </Link>
      }
    >
      <Seo title="Recuperar contraseña" noindex />
      {done ? (
        <Alert tone="success">{done} Revisa también la carpeta de spam. El enlace caduca en 30 minutos.</Alert>
      ) : (
        <form onSubmit={form.handleSubmit} noValidate style={{ display: 'grid', gap: 'var(--s-5)' }}>
          <FormError>{form.formError}</FormError>
          <Field label="Correo electrónico" error={form.errors.email}>
            <Input type="email" autoComplete="email" autoFocus value={form.values.email} onChange={(e) => form.setValue('email', e.target.value)} />
          </Field>
          <Button type="submit" variant="primary" block loading={form.submitting}>
            Enviar enlace
          </Button>
        </form>
      )}
    </AuthCard>
  );
}
