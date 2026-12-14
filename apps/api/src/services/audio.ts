import { spawn } from 'node:child_process';

/**
 * Procesado de audio con ffmpeg (decisión D-05):
 * - Preview protegida: MP3 128 kbps, 44.1 kHz, con el voice tag superpuesto periódicamente
 *   (primer tag a los 4 s, luego cada `tagIntervalSeconds`). Opcionalmente recortada.
 * - Análisis: duración y forma de onda (picos normalizados) para el reproductor.
 */
const SAMPLE_RATE = 44_100;
const TAG_OFFSET_MS = 4_000;
const WAVEFORM_POINTS = 200;
const ANALYSIS_RATE = 4_000;

interface PreviewOptions {
  sourcePath: string;
  tagPath: string;
  outputPath: string;
  startSeconds: number;
  durationSeconds: number | null;
  tagIntervalSeconds: number;
}

interface AudioAnalysis {
  durationSeconds: number;
  peaks: number[];
}

export interface AudioProcessor {
  generatePreview(opts: PreviewOptions): Promise<void>;
  analyze(path: string): Promise<AudioAnalysis>;
}

/** Ejecuta ffmpeg (o ffprobe); con `collectStdout`, devuelve su salida. Falla con el final de stderr. */
export function runFfmpeg(bin: string, args: string[], collectStdout = false): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    const out: Buffer[] = [];
    let err = '';
    child.stdout.on('data', (c: Buffer) => collectStdout && out.push(c));
    child.stderr.on('data', (c: Buffer) => {
      err = (err + c.toString()).slice(-2000);
    });
    child.on('error', (e) => reject(new Error(`No se pudo ejecutar ffmpeg (${bin}): ${e.message}`)));
    child.on('close', (code) =>
      code === 0 ? resolve(Buffer.concat(out)) : reject(new Error(`ffmpeg terminó con código ${code}: ${err.trim()}`)),
    );
  });
}

export function createAudioProcessor(ffmpegPath: string): AudioProcessor {
  return {
    async generatePreview(o) {
      const interval = o.tagIntervalSeconds;
      const trim = [`atrim=start=${o.startSeconds}`, o.durationSeconds ? `duration=${o.durationSeconds}` : null]
        .filter(Boolean)
        .join(':');
      const fmt = `aresample=${SAMPLE_RATE},aformat=sample_fmts=fltp:channel_layouts=stereo`;
      const filter = [
        `[0:a]${trim},asetpts=PTS-STARTPTS,${fmt}[m]`,
        `[1:a]${fmt},adelay=${TAG_OFFSET_MS}:all=1,apad=whole_dur=${interval},atrim=0:${interval},` +
          `aloop=loop=-1:size=${interval * SAMPLE_RATE},asetpts=N/SR/TB[t]`,
        `[m][t]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.95[out]`,
      ].join(';');
      await runFfmpeg(ffmpegPath, [
        '-hide_banner', '-loglevel', 'error', '-y',
        '-i', o.sourcePath,
        '-i', o.tagPath,
        '-filter_complex', filter,
        '-map', '[out]',
        '-map_metadata', '-1',
        '-c:a', 'libmp3lame', '-b:a', '128k', '-ar', String(SAMPLE_RATE),
        o.outputPath,
      ]);
    },

    async analyze(path) {
      const pcm = await runFfmpeg(
        ffmpegPath,
        ['-hide_banner', '-loglevel', 'error', '-i', path, '-ac', '1', '-ar', String(ANALYSIS_RATE), '-f', 's16le', '-'],
        true,
      );
      const samples = Math.floor(pcm.length / 2);
      if (samples === 0) throw new Error('El archivo de audio no contiene muestras');
      const bucket = Math.max(1, Math.floor(samples / WAVEFORM_POINTS));
      const raw: number[] = [];
      for (let b = 0; b < WAVEFORM_POINTS && b * bucket < samples; b++) {
        let peak = 0;
        const end = Math.min(samples, (b + 1) * bucket);
        for (let i = b * bucket; i < end; i++) peak = Math.max(peak, Math.abs(pcm.readInt16LE(i * 2)));
        raw.push(peak);
      }
      const max = Math.max(...raw, 1);
      return {
        durationSeconds: Math.round(samples / ANALYSIS_RATE),
        peaks: raw.map((v) => Math.round((v / max) * 100) / 100),
      };
    },
  };
}
