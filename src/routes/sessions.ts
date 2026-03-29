// ============================================================
// src/routes/sessions.ts
// POST /sessions  |  GET /sessions/:sessionId  |  DELETE /sessions/:sessionId
// ============================================================
import type { FastifyPluginAsync } from 'fastify'
import {
  CreateSessionBodySchema,
  SessionParamsSchema,
} from '../schemas/session.schema.js'
import {
  createSession,
  getSession,
  deleteSession,
  AppError,
} from '../services/session-manager.js'

const sessionsRoutes: FastifyPluginAsync = async (fastify) => {
  // POST /sessions
  fastify.post('/sessions', async (request, reply) => {
    const parseResult = CreateSessionBodySchema.safeParse(request.body)
    if (!parseResult.success) {
      return reply.status(400).send({
        error: parseResult.error.errors.map((e) => e.message).join('; '),
        code: 'VALIDATION_ERROR',
      })
    }

    try {
      const result = await createSession(parseResult.data, request.log)
      return reply.status(201).send(result)
    } catch (err) {
      if (err instanceof AppError) {
        return reply.status(err.statusCode).send({ error: err.message, code: err.code })
      }
      request.log.error({ err }, 'Erro inesperado em POST /sessions')
      return reply.status(500).send({ error: 'Erro interno', code: 'INTERNAL_ERROR' })
    }
  })

  // GET /sessions/:sessionId
  fastify.get('/sessions/:sessionId', async (request, reply) => {
    const parseResult = SessionParamsSchema.safeParse(request.params)
    if (!parseResult.success) {
      return reply.status(400).send({
        error: parseResult.error.errors.map((e) => e.message).join('; '),
        code: 'VALIDATION_ERROR',
      })
    }

    try {
      const session = getSession(parseResult.data.sessionId)
      return reply.status(200).send({
        sessionId: session.sessionId,
        status: session.status,
        progress: session.progress,
        downloadSpeed: session.downloadSpeed,
        uploadSpeed: session.uploadSpeed,
        peers: session.peers,
        timeToFirstByte: session.timeToFirstByte,
      })
    } catch (err) {
      if (err instanceof AppError) {
        return reply.status(err.statusCode).send({ error: err.message, code: err.code })
      }
      return reply.status(500).send({ error: 'Erro interno', code: 'INTERNAL_ERROR' })
    }
  })

  // DELETE /sessions/:sessionId
  fastify.delete('/sessions/:sessionId', async (request, reply) => {
    const parseResult = SessionParamsSchema.safeParse(request.params)
    if (!parseResult.success) {
      return reply.status(400).send({
        error: parseResult.error.errors.map((e) => e.message).join('; '),
        code: 'VALIDATION_ERROR',
      })
    }

    try {
      await deleteSession(parseResult.data.sessionId, request.log)
      return reply.status(204).send()
    } catch (err) {
      if (err instanceof AppError) {
        return reply.status(err.statusCode).send({ error: err.message, code: err.code })
      }
      return reply.status(500).send({ error: 'Erro interno', code: 'INTERNAL_ERROR' })
    }
  })
}

export default sessionsRoutes
