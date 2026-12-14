import {
  cloneElement,
  isValidElement,
  useId,
  useState,
  type InputHTMLAttributes,
  type ReactElement,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { Icon } from './Icon';
import s from './Form.module.css';

interface FieldProps {
  label: string;
  error?: string;
  hint?: ReactNode;
  optional?: boolean;
  /** Control único (Input/Textarea/Select): recibe id, aria-invalid y aria-describedby automáticamente. */
  children: ReactElement<Record<string, unknown>>;
  className?: string;
}

/** Campo accesible: etiqueta asociada, pista y error anunciados al lector de pantalla. */
export function Field({ label, error, hint, optional, children, className }: FieldProps) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const control = isValidElement(children)
    ? cloneElement(children, {
        id,
        'aria-invalid': error ? true : undefined,
        'aria-describedby': [hintId, errorId].filter(Boolean).join(' ') || undefined,
      })
    : children;
  return (
    <div className={[s.field, className].filter(Boolean).join(' ')}>
      <div className={s.labelRow}>
        <label htmlFor={id} className={s.label}>
          {label}
        </label>
        {optional && <span className={s.optional}>Opcional</span>}
      </div>
      {control}
      {hint && !error && (
        <p id={hintId} className={s.hint}>
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className={s.error} role="alert">
          <Icon name="alert" size={14} />
          {error}
        </p>
      )}
    </div>
  );
}

export const Input = ({ className, ...p }: InputHTMLAttributes<HTMLInputElement>) => (
  <input className={[s.control, className].filter(Boolean).join(' ')} {...p} />
);

/** Contraseña con botón para mostrarla u ocultarla. Recibe del `Field` el id y los aria-* como un `Input` normal. */
export function PasswordInput({ className, ...p }: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>) {
  const [visible, setVisible] = useState(false);
  return (
    <span className={s.password}>
      <input className={[s.control, className].filter(Boolean).join(' ')} {...p} type={visible ? 'text' : 'password'} />
      <button
        type="button"
        className={s.reveal}
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'}
        aria-pressed={visible}
      >
        <Icon name={visible ? 'eyeOff' : 'eye'} size={18} />
      </button>
    </span>
  );
}

export const Textarea = ({ className, ...p }: TextareaHTMLAttributes<HTMLTextAreaElement>) => (
  <textarea className={[s.control, className].filter(Boolean).join(' ')} {...p} />
);

export const Select = ({ className, ...p }: SelectHTMLAttributes<HTMLSelectElement>) => (
  <select className={[s.control, s.select, className].filter(Boolean).join(' ')} {...p} />
);

export function Checkbox({ label, ...p }: { label: ReactNode } & Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>) {
  return (
    <label className={s.checkbox}>
      <input type="checkbox" {...p} />
      <span>{label}</span>
    </label>
  );
}

export function FormError({ children }: { children: ReactNode }) {
  if (!children) return null;
  return (
    <div className={s.formError} role="alert">
      <Icon name="alert" size={18} />
      <span>{children}</span>
    </div>
  );
}
