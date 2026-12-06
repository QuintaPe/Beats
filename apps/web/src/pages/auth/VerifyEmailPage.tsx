import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { ButtonLink } from '../../components/Button';
import { Alert, LoadingState } from '../../components/Feedback';
import { SESSION_KEY, useSession } from '../../features/auth/session';
import { api, errorMessage } from '../../lib/api';
import { Seo } from '../../lib/seo';
import { AuthCard } from './AuthCard';

export default function VerifyEmailPage() {
  const [sp] = useSearchParams();
  const token = sp.get('token') ?? '';
  const { data: current } = useSession();
  const qc = useQueryClient();
  const [state, setState] = useState<{ status: 'pending' | 'ok' | 'error'; message?: string }>({ status: 'pending' });
  const sent = useRef(false);

  useEffect(() => {
    if (sent.current) return; // evita el doble envío del modo estricto de React (el token es de un solo uso)
    sent.current = true;
    if (!token) {
      setState({ status: 'error', message: 'El enlace está incompleto.' });
      return;
    }
    api
      .post('/auth/verify-email', { token })
      .then(() => {
        void qc.invalidateQueries({ queryKey: SESSION_KEY });
        setState({ status: 'ok' });
      })
      .catch((err) => setState({ status: 'error', message: errorMessage(err) }));
  }, [token, qc]);

  return (
    <AuthCard title="Verificación de correo">
      <Seo title="Verificar correo" noindex />
      {state.status === 'pending' && <LoadingState label="Verificando…" />}
      {state.status === 'ok' && <Alert tone="success">¡Correo confirmado! Ya recibirás tus licencias y archivos sin problemas.</Alert>}
      {state.status === 'error' && (
        <Alert tone="danger">
          {state.message} Puedes pedir un nuevo enlace desde tu cuenta.
        </Alert>
      )}
      {state.status !== 'pending' && (
        <ButtonLink to={current ? '/cuenta' : '/entrar'} variant="primary" block>
          {current ? 'Ir a mi cuenta' : 'Iniciar sesión'}
        </ButtonLink>
      )}
    </AuthCard>
  );
}
