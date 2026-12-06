import { describe, expect, it } from 'vitest';
import { detectMime, validateFile } from './upload';

const file = (name: string, type: string, size = 10) => {
  const f = new File(['x'], name, { type });
  Object.defineProperty(f, 'size', { value: size });
  return f;
};

describe('validación de subidas en cliente', () => {
  it('deduce el MIME por la extensión cuando el navegador no lo da', () => {
    expect(detectMime(file('stems.ZIP', ''))).toBe('application/zip');
    expect(detectMime(file('beat.wav', 'audio/x-wav'))).toBe('audio/x-wav');
  });

  it('aplica las mismas reglas que el servidor', () => {
    expect(validateFile('audio', file('beat.wav', 'audio/wav'))).toBeNull();
    expect(validateFile('audio', file('beat.flac', 'audio/flac'))).toMatch(/Formato no permitido/);
    expect(validateFile('cover', file('a.png', 'image/png', 6 * 1024 * 1024))).toMatch(/máximo 5 MB/);
    expect(validateFile('stems', file('stems.zip', ''))).toBeNull();
  });
});
