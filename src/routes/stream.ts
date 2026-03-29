// ============================================================
// src/routes/stream.ts
// GET /stream/:sessionId — streaming com suporte a Range requests
// ============================================================
import type { FastifyPluginAsync } from 'fastify'
import mime from 'mime-types'
import { SessionParamsSchema } from '../schemas/session.schema.js'
import {
  getSession,
  createFileStream,
  AppError,
} from '../services/session-manager.js'

/**
 * Conecta um ReadableStream (WebTorrent/streamx) ao socket HTTP de forma segura.
 *
 * Problemas tratados:
 * - "Writable stream closed prematurely": ocorre quando o cliente faz seek, fecha
 *   a aba ou cancela a requisição antes do stream terminar. Destruímos o readable
 *   silenciosamente — não é um erro da aplicação.
 * - Qualquer outro erro no readable é logado mas não derruba o processo.
 */
function pipeStream(
  stream: NodeJS.ReadableStream,
  raw: import('http').ServerResponse,
  log: import('fastify').FastifyBaseLogger,
): void {
  // Quando o cliente fecha a conexão → destrói o readable para liberar recursos
  const onClientClose = (): void => {
    ;(stream as NodeJS.ReadableStream & { destroy?: () => void }).destroy?.()
  }
  raw.on('close', onClientClose)

  // Erros no readable (incluindo "Writable stream closed prematurely"
  // propagado de volta pelo streamx)
  ;(stream as NodeJS.EventEmitter).on('error', (err: Error) => {
    raw.off('close', onClientClose)
    // Desconexão do cliente — silencioso, não é bug
    if (
      err.message === 'Writable stream closed prematurely' ||
      err.message.includes('premature') ||
      err.message.includes('aborted')
    ) {
      return
    }
    log.warn({ err }, '[stream] Erro no readable stream')
  })

  stream.pipe(raw)
}

const streamRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get('/stream/:sessionId', async (request, reply) => {
    // --- Validação de params ---
    const parseResult = SessionParamsSchema.safeParse(request.params)
    if (!parseResult.success) {
      return reply.status(400).send({
        error: parseResult.error.errors.map((e) => e.message).join('; '),
        code: 'VALIDATION_ERROR',
      })
    }

    const { sessionId } = parseResult.data

    // --- Recupera sessão ---
    let session: ReturnType<typeof getSession>
    try {
      session = getSession(sessionId)
    } catch (err) {
      if (err instanceof AppError) {
        return reply.status(err.statusCode).send({ error: err.message, code: err.code })
      }
      return reply.status(500).send({ error: 'Erro interno', code: 'INTERNAL_ERROR' })
    }

    const { size, name } = session.selectedFile
    const contentType = mime.lookup(name) || 'application/octet-stream'

    // --- Parse do Range header ---
    const rangeHeader = (request.headers as Record<string, string | undefined>)['range']

    if (rangeHeader) {
      // Formato esperado: "bytes=<start>-<end>" ou "bytes=<start>-"
      const match = /^bytes=(\d+)-(\d*)$/.exec(rangeHeader)
      if (!match) {
        return reply.status(416).send({
          error: 'Range header inválido',
          code: 'INVALID_RANGE',
        })
      }

      const start = parseInt(match[1]!, 10)
      const rawEnd = match[2]!
      const end = rawEnd !== '' ? parseInt(rawEnd, 10) : size - 1

      // Validações de integridade
      if (start > end || end >= size) {
        reply.raw.setHeader('Content-Range', `bytes */${size}`)
        return reply.status(416).send({
          error: 'Range fora dos limites',
          code: 'RANGE_OUT_OF_BOUNDS',
        })
      }

      const chunkSize = end - start + 1

      let stream: NodeJS.ReadableStream
      try {
        stream = createFileStream(sessionId, { start, end })
      } catch (err) {
        if (err instanceof AppError) {
          return reply.status(err.statusCode).send({ error: err.message, code: err.code })
        }
        return reply.status(503).send({ error: 'Engine indisponível', code: 'ENGINE_ERROR' })
      }

      reply.raw.writeHead(206, {
        'Content-Type': contentType,
        'Accept-Ranges': 'bytes',
        'Content-Range': `bytes ${start}-${end}/${size}`,
        'Content-Length': String(chunkSize),
      })

      pipeStream(stream, reply.raw, request.log)
      return reply
    }

    // --- Sem Range: resposta 200 completa ---
    let stream: NodeJS.ReadableStream
    try {
      stream = createFileStream(sessionId)
    } catch (err) {
      if (err instanceof AppError) {
        return reply.status(err.statusCode).send({ error: err.message, code: err.code })
      }
      return reply.status(503).send({ error: 'Engine indisponível', code: 'ENGINE_ERROR' })
    }

    reply.raw.writeHead(200, {
      'Content-Type': contentType,
      'Accept-Ranges': 'bytes',
      'Content-Length': String(size),
    })

    pipeStream(stream, reply.raw, request.log)
    return reply
  })
}

export default streamRoutes
