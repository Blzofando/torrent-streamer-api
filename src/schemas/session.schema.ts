// ============================================================
// src/schemas/session.schema.ts — Validação Zod das rotas
// ============================================================
import { z } from 'zod'

// --------------- POST /sessions ---------------

export const CreateSessionBodySchema = z.object({
  magnet: z.string().optional(),
  torrentUrl: z.string().url('torrentUrl deve ser uma URL válida').optional(),
  fileIndex: z.number().int().nonnegative().optional(),
}).refine(
  (data) => data.magnet !== undefined || data.torrentUrl !== undefined,
  { message: 'Informe magnet ou torrentUrl', path: ['magnet'] },
)

export type CreateSessionBody = z.infer<typeof CreateSessionBodySchema>

// --------------- GET /sessions/:sessionId ---------------

export const SessionParamsSchema = z.object({
  sessionId: z.string().uuid('sessionId deve ser um UUID v4'),
})

export type SessionParams = z.infer<typeof SessionParamsSchema>

// --------------- GET /stream/:sessionId ---------------
// Reutiliza SessionParamsSchema

// --------------- Respostas ---------------

export const TorrentFileInfoSchema = z.object({
  index: z.number(),
  name: z.string(),
  size: z.number(),
  mimeType: z.string(),
})

export const CreateSessionResponseSchema = z.object({
  sessionId: z.string(),
  name: z.string(),
  files: z.array(TorrentFileInfoSchema),
  selectedFile: z.object({
    index: z.number(),
    name: z.string(),
    size: z.number(),
  }),
  streamUrl: z.string(),
})

export const SessionStatusResponseSchema = z.object({
  sessionId: z.string(),
  status: z.enum(['connecting', 'downloading', 'done', 'error']),
  progress: z.number(),
  downloadSpeed: z.number(),
  uploadSpeed: z.number(),
  peers: z.number(),
  timeToFirstByte: z.number().nullable(),
})

export const ErrorResponseSchema = z.object({
  error: z.string(),
  code: z.string(),
})
