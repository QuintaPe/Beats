import { useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router';
import type { AdminBeat } from '@beats/shared';
import a from '../../features/admin/admin.module.css';
import { BeatInfoForm } from '../../features/admin/BeatInfoForm';
import { api } from '../../lib/api';

export default function NewBeatPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  return (
    <>
      <div className={a.head}>
        <div>
          <Link to="/admin/beats" className={a.muted}>
            ← Beats
          </Link>
          <h1 className={a.title}>Nuevo beat</h1>
          <p className={a.sub}>Se crea como borrador. Después podrás subir los archivos, generar la preview y fijar precios.</p>
        </div>
      </div>
      <div className={a.panel} style={{ maxWidth: 760 }}>
        <BeatInfoForm
          submitLabel="Crear borrador"
          onSubmit={async (data) => {
            const { beat } = await api.post<{ beat: AdminBeat }>('/admin/beats', data);
            void qc.invalidateQueries({ queryKey: ['admin'] });
            navigate(`/admin/beats/${beat.id}`, { replace: true });
          }}
        />
      </div>
    </>
  );
}
