import { createReadStream, createWriteStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import type { Readable } from 'node:stream';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { Config } from '../config/env.js';

/**
 * 'public': portadas y previews. 'private': originales (solo URLs firmadas). ADR-0005.
 * Si el proveedor no ofrece bucket público, ambos pueden ser el mismo bucket privado y las portadas y previews se
 * sirven con la redirección firmada de /media (ADR-0013).
 */
export type BucketScope = 'public' | 'private';

export interface ObjectInfo {
  size: number;
  contentType: string | undefined;
}

export interface Storage {
  presignUpload(p: { scope: BucketScope; key: string; contentType: string; expiresIn: number }): Promise<string>;
  presignDownload(p: { scope: BucketScope; key: string; filename: string; expiresIn: number }): Promise<string>;
  /** URL firmada para mostrar el objeto en la página (sin `attachment`). `signingDate` fija la URL para que sea cacheable. */
  presignView(p: { scope: BucketScope; key: string; expiresIn: number; signingDate: Date }): Promise<string>;
  head(scope: BucketScope, key: string): Promise<ObjectInfo | null>;
  download(scope: BucketScope, key: string, toPath: string): Promise<void>;
  upload(scope: BucketScope, key: string, fromPath: string, contentType: string): Promise<void>;
  delete(scope: BucketScope, key: string): Promise<void>;
  publicUrl(key: string): string;
}

export function createS3Storage(cfg: Config['storage']): Storage {
  const client = new S3Client({
    endpoint: cfg.endpoint,
    region: cfg.region,
    forcePathStyle: cfg.forcePathStyle,
    credentials: { accessKeyId: cfg.accessKeyId, secretAccessKey: cfg.secretAccessKey },
  });
  const bucket = (scope: BucketScope) => (scope === 'public' ? cfg.publicBucket : cfg.privateBucket);

  return {
    presignUpload: ({ scope, key, contentType, expiresIn }) =>
      getSignedUrl(client, new PutObjectCommand({ Bucket: bucket(scope), Key: key, ContentType: contentType }), {
        expiresIn,
      }),

    presignDownload: ({ scope, key, filename, expiresIn }) =>
      getSignedUrl(
        client,
        new GetObjectCommand({
          Bucket: bucket(scope),
          Key: key,
          ResponseContentDisposition: `attachment; filename="${filename.replace(/[^\w.\- ]/g, '_')}"`,
        }),
        { expiresIn },
      ),

    presignView: ({ scope, key, expiresIn, signingDate }) =>
      getSignedUrl(client, new GetObjectCommand({ Bucket: bucket(scope), Key: key }), { expiresIn, signingDate }),

    async head(scope, key) {
      try {
        const r = await client.send(new HeadObjectCommand({ Bucket: bucket(scope), Key: key }));
        return { size: r.ContentLength ?? 0, contentType: r.ContentType };
      } catch (err) {
        const status = (err as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
        if (status === 404) return null;
        throw err;
      }
    },

    async download(scope, key, toPath) {
      const r = await client.send(new GetObjectCommand({ Bucket: bucket(scope), Key: key }));
      if (!r.Body) throw new Error(`Objeto vacío: ${key}`);
      await pipeline(r.Body as Readable, createWriteStream(toPath));
    },

    async upload(scope, key, fromPath, contentType) {
      const { size } = await stat(fromPath);
      await client.send(
        new PutObjectCommand({
          Bucket: bucket(scope),
          Key: key,
          Body: createReadStream(fromPath),
          ContentLength: size,
          ContentType: contentType,
          CacheControl: scope === 'public' ? 'public, max-age=31536000, immutable' : undefined,
        }),
      );
    },

    async delete(scope, key) {
      await client.send(new DeleteObjectCommand({ Bucket: bucket(scope), Key: key }));
    },

    publicUrl: (key) => `${cfg.publicBaseUrl}/${key}`,
  };
}
