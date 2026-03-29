// ============================================================
// src/server.ts — Bootstrap do Fastify
// ============================================================
import 'node:process'
import Fastify from 'fastify'
import cors from '@fastify/cors'
import sessionsRoutes from './routes/sessions.js'
import streamRoutes from './routes/stream.js'
import searchRoutes from './routes/search.js'
import { startCleanupTimer, stopCleanupTimer } from './services/session-manager.js'
import { destroyClient } from './services/torrent-engine.js'

// Carrega .env manualmente se existir (sem depender de dotenv em runtime leve)
import { existsSync, readFileSync } from 'fs'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'

const __dirname = dirname(fileURLToPath(import.meta.url))

function loadEnv(): void {
  const envPath = resolve(process.cwd(), '.env')
  if (!existsSync(envPath)) return
  const lines = readFileSync(envPath, 'utf8').split('\n')
  for (const line of lines) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const eqIdx = trimmed.indexOf('=')
    if (eqIdx === -1) continue
    const key = trimmed.slice(0, eqIdx).trim()
    const value = trimmed.slice(eqIdx + 1).trim()
    if (key && !(key in process.env)) {
      process.env[key] = value
    }
  }
}

async function main(): Promise<void> {
  loadEnv()

  const port = parseInt(process.env['PORT'] ?? '3000', 10)
  const host = process.env['HOST'] ?? '0.0.0.0'
  const isProd = process.env['NODE_ENV'] === 'production'

  const fastify = Fastify({
    logger: {
      level: isProd ? 'warn' : 'info',
      transport: isProd
        ? undefined
        : {
            target: 'pino-pretty',
            options: {
              translateTime: 'HH:MM:ss Z',
              ignore: 'pid,hostname',
            },
          },
    },
    disableRequestLogging: false,
  })

  // --- CORS ---
  await fastify.register(cors, {
    origin: true,
    methods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Range'],
    exposedHeaders: ['Content-Range', 'Accept-Ranges', 'Content-Length'],
  })

  // --- Rotas ---
  await fastify.register(sessionsRoutes)
  await fastify.register(streamRoutes)
  await fastify.register(searchRoutes)

  // --- Health check ---
  fastify.get('/health', async () => ({ status: 'ok', ts: new Date().toISOString() }))

  // --- Painel de testes (apenas em dev) ---
  if (!isProd) {
    fastify.get('/test', async (_req, reply) => {
      const htmlPath = resolve(process.cwd(), 'test.html')
      if (!existsSync(htmlPath)) {
        return reply.status(404).send('test.html não encontrado')
      }
      const html = readFileSync(htmlPath, 'utf8')
      return reply.type('text/html').send(html)
    })
    fastify.log.info('Painel de testes disponível em /test')
  }

  // --- TTL automático de sessões ---
  startCleanupTimer(fastify.log)

  // --- Graceful shutdown ---
  const shutdown = async (signal: string): Promise<void> => {
    fastify.log.info({ signal }, 'Encerrando servidor...')
    stopCleanupTimer()
    await destroyClient(fastify.log)
    await fastify.close()
    process.exit(0)
  }

  process.on('SIGINT', () => void shutdown('SIGINT'))
  process.on('SIGTERM', () => void shutdown('SIGTERM'))

  // --- Start ---
  try {
    await fastify.listen({ port, host })
    fastify.log.info(`Servidor rodando em http://${host}:${port}`)
  } catch (err) {
    fastify.log.error(err)
    process.exit(1)
  }
}

void main()
