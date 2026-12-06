import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { loginSchema } from '@beats/shared';
import { ApiError } from './api';
import { useForm } from './useForm';

describe('useForm', () => {
  it('valida con el esquema compartido y no envía si hay errores', async () => {
    const submit = vi.fn();
    const { result } = renderHook(() => useForm(loginSchema, { email: 'no-es-correo', password: '' }, submit));
    await act(() => result.current.handleSubmit());
    expect(submit).not.toHaveBeenCalled();
    expect(Object.keys(result.current.errors).sort()).toEqual(['email', 'password']);
  });

  it('envía los datos transformados (correo normalizado)', async () => {
    const submit = vi.fn().mockResolvedValue(undefined);
    const { result } = renderHook(() => useForm(loginSchema, { email: '  Ana@Example.COM ', password: 'secreto' }, submit));
    await act(() => result.current.handleSubmit());
    expect(submit).toHaveBeenCalledWith({ email: 'ana@example.com', password: 'secreto' });
  });

  it('muestra los errores de campo devueltos por el servidor y los limpia al editar', async () => {
    const submit = vi.fn().mockRejectedValue(new ApiError(409, 'EMAIL_TAKEN', 'Ya existe', [{ path: 'email', message: 'Ese correo ya está registrado' }]));
    const { result } = renderHook(() => useForm(loginSchema, { email: 'ana@example.com', password: 'x' }, submit));
    await act(() => result.current.handleSubmit());
    expect(result.current.errors.email).toBe('Ese correo ya está registrado');
    expect(result.current.formError).toBe('Ya existe');
    expect(result.current.submitting).toBe(false);
    act(() => result.current.setValue('email', 'otra@example.com'));
    expect(result.current.errors.email).toBeUndefined();
  });
});
