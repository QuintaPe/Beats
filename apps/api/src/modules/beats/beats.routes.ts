import { Router } from 'express';
import {
  adminBeatsQuerySchema,
  assignAssetSchema,
  beatCreateSchema,
  beatLicensesSchema,
  beatUpdateSchema,
  FILE_TYPES,
  idSchema,
  previewGenerateSchema,
} from '@beats/shared';
import { z } from 'zod';
import { parse, parsePatch } from '../../lib/validation.js';
import type { BeatsService } from './beats.service.js';

const fileTypeParam = z.enum(FILE_TYPES, { message: 'Tipo de archivo no válido' });

/** /admin/beats — gestión de instrumentales. */
export function createAdminBeatsRouter(beats: BeatsService) {
  const r = Router();
  const id = (raw: unknown) => parse(idSchema, raw);

  r.get('/', async (req, res) => {
    res.json(await beats.list(parse(adminBeatsQuerySchema, req.query)));
  });

  r.post('/', async (req, res) => {
    res.status(201).json({ beat: await beats.create(parse(beatCreateSchema, req.body), req.user?.id) });
  });

  r.get('/:id', async (req, res) => {
    const beatId = id(req.params.id);
    res.json({ beat: await beats.get(beatId), publishProblems: await beats.publishProblems(beatId) });
  });

  r.patch('/:id', async (req, res) => {
    res.json({ beat: await beats.update(id(req.params.id), parsePatch(beatUpdateSchema, req.body), req.user?.id) });
  });

  r.delete('/:id', async (req, res) => {
    await beats.remove(id(req.params.id), req.user?.id);
    res.status(204).end();
  });

  r.put('/:id/licenses', async (req, res) => {
    res.json({ beat: await beats.setLicenses(id(req.params.id), parse(beatLicensesSchema, req.body), req.user?.id) });
  });

  r.put('/:id/cover', async (req, res) => {
    const { assetId } = parse(assignAssetSchema, req.body);
    res.json({ beat: await beats.setCover(id(req.params.id), assetId, req.user?.id) });
  });

  r.put('/:id/files/:fileType', async (req, res) => {
    const { assetId } = parse(assignAssetSchema, req.body);
    const ft = parse(fileTypeParam, req.params.fileType);
    res.json({ beat: await beats.setFile(id(req.params.id), ft, assetId, req.user?.id) });
  });

  r.delete('/:id/files/:fileType', async (req, res) => {
    const ft = parse(fileTypeParam, req.params.fileType);
    res.json({ beat: await beats.removeFile(id(req.params.id), ft, req.user?.id) });
  });

  r.post('/:id/preview', async (req, res) => {
    const opts = parse(previewGenerateSchema, req.body ?? {});
    res.status(202).json({ beat: await beats.requestPreview(id(req.params.id), opts, req.user?.id) });
  });

  r.post('/:id/publish', async (req, res) => {
    res.json({ beat: await beats.publish(id(req.params.id), req.user?.id) });
  });

  r.post('/:id/unpublish', async (req, res) => {
    res.json({ beat: await beats.unpublish(id(req.params.id), req.user?.id) });
  });

  r.post('/:id/archive', async (req, res) => {
    res.json({ beat: await beats.archive(id(req.params.id), req.user?.id) });
  });

  return r;
}
