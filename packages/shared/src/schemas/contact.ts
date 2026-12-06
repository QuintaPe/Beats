import { z } from 'zod';
import { emailSchema, lineText, multilineText } from './common.js';

export const contactSchema = z.strictObject({
  name: lineText(2, 80, 'El nombre'),
  email: emailSchema,
  subject: lineText(3, 150, 'El asunto'),
  message: multilineText(10, 5000, 'El mensaje'),
  /** Honeypot: campo oculto que un humano deja vacío. */
  website: z.string().max(200).optional(),
});
export type ContactInput = z.infer<typeof contactSchema>;
