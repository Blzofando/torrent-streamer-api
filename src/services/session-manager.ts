// ============================================================
// src/services/session-manager.ts
// CRUD de sessões + cache + TTL automático
// ============================================================
import { v4 as uuidv4 } from 'uuid'
import type { FastifyBaseLogger } from 'fastify'
import type { Session, CreateSessionResult, TorrentFileInfo } from '../types/index.js'
import { addTorrent, destroyTorrent } from './torrent-engine.js'
import { extractFileInfos, selectFileIndex } from './file-selector.js'
import type { TorrentRef, TorrentFileRef } from './torrent-engine.js'

// ----------- Erros de domínio -----------

export class AppError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly statusCode: number,
  ) {
    super(message)
    this.name = 'AppError'
  }
}

// ----------- Store em memória -----------

const sessions = new Map<string, Session>()

/** infoHash → sessionId (para deduplicação) */
const infoHashToSession = new Map<string, string>()

// ----------- TTL automático -----------

let cleanupTimer: ReturnType<typeof setInterval> | null = null

export function startCleanupTimer(logger: FastifyBaseLogger): void {
  const intervalSec = parseInt(
    process.env['SESSION_CLEANUP_INTERVAL_SECONDS'] ?? '60',
    10,
  )
  const ttlMin = parseInt(process.env['SESSION_TTL_MINUTES'] ?? '30', 10)
  const ttlMs = ttlMin * 60 * 1000

  cleanupTimer = setInterval(async () => {
    const now = Date.now()
    const expired: string[] = []

    sessions.forEach((session, id) => {
      if (now - session.lastActivityAt > ttlMs) {
        expired.push(id)
      }
    })

    for (const id of expired) {
      logger.info({ sessionId: id }, '[SessionManager] Encerrando sessão expirada')
      await deleteSession(id, logger)
    }
  }, intervalSec * 1000)

  logger.info(
    { intervalSec, ttlMin },
    '[SessionManager] Timer de TTL iniciado',
  )
}

export function stopCleanupTimer(): void {
  if (cleanupTimer) {
    clearInterval(cleanupTimer)
    cleanupTimer = null
  }
}

// ----------- CRUD -----------

/**
 * Cria uma nova sessão de streaming.
 * Se um torrent com o mesmo infoHash já existir, lança 409.
 */
export async function createSession(
  input: { magnet?: string; torrentUrl?: string; fileIndex?: number },
  logger: FastifyBaseLogger,
): Promise<CreateSessionResult> {
  const source = (input.magnet ?? input.torrentUrl)!
  const startTs = Date.now()

  logger.info({ source: source.slice(0, 80) }, '[SessionManager] Adicionando torrent')

  let torrent: TorrentRef
  try {
    torrent = await addTorrent(source, logger)
  } catch (err) {
    throw new AppError(
      `Falha ao adicionar torrent: ${(err as Error).message}`,
      'ENGINE_ERROR',
      503,
    )
  }

  // Verificar duplicata após obter infoHash real
  const existingId = infoHashToSession.get(torrent.infoHash)
  if (existingId) {
    const existingSession = sessions.get(existingId)
    if (existingSession) {
      // Se for o mesmo torrent (infoHash), retornamos a sessão existente com status 200
      logger.info({ sessionId: existingId }, '[SessionManager] Reutilizando sessão existente (deduplicação)')
      
      // Se for um objeto de torrent diferente (por algum motivo do engine), destruímos o novo
      if ((existingSession.torrentRef as TorrentRef).infoHash !== torrent.infoHash) {
         await destroyTorrent(torrent, logger)
      }

      return {
        sessionId: existingSession.sessionId,
        name: existingSession.name,
        files: existingSession.files,
        selectedFile: existingSession.selectedFile,
        streamUrl: existingSession.streamUrl,
      }
    }
  }

  const sessionId = uuidv4()
  const timeToFirstByte = Date.now() - startTs

  // Selecionar arquivo
  let selectedIdx: number
  try {
    selectedIdx = selectFileIndex(
      torrent.files.map((f: TorrentFileRef) => ({
        name: f.name,
        length: f.length,
      })),
      input.fileIndex,
    )
  } catch (err) {
    await destroyTorrent(torrent, logger)
    throw new AppError((err as Error).message, 'INVALID_FILE_INDEX', 400)
  }

  const fileInfos: TorrentFileInfo[] = extractFileInfos(
    torrent.files.map((f: TorrentFileRef) => ({ name: f.name, length: f.length })),
  )

  const selectedFileInfo = fileInfos[selectedIdx]!
  const streamUrl = `/stream/${sessionId}`

  const session: Session = {
    sessionId,
    infoHash: torrent.infoHash,
    name: torrent.name,
    files: fileInfos,
    selectedFile: {
      index: selectedFileInfo.index,
      name: selectedFileInfo.name,
      size: selectedFileInfo.size,
    },
    streamUrl,
    status: 'connecting',
    progress: torrent.progress,
    downloadSpeed: torrent.downloadSpeed,
    uploadSpeed: torrent.uploadSpeed,
    peers: torrent.numPeers,
    createdAt: startTs,
    lastActivityAt: Date.now(),
    timeToFirstByte,
    torrentRef: torrent,
  }

  sessions.set(sessionId, session)
  infoHashToSession.set(torrent.infoHash, sessionId)

  // Atualizar status dinamicamente via eventos do torrent
  const torrentObj = torrent as unknown as {
    on: (ev: string, fn: (...args: unknown[]) => void) => void
  }

  torrentObj.on('download', () => {
    const s = sessions.get(sessionId)
    if (s) {
      s.status = 'downloading'
      s.progress = torrent.progress
      s.downloadSpeed = torrent.downloadSpeed
      s.uploadSpeed = torrent.uploadSpeed
      s.peers = torrent.numPeers
    }
  })

  torrentObj.on('done', () => {
    const s = sessions.get(sessionId)
    if (s) {
      s.status = 'done'
      s.progress = 1
    }
    logger.info({ sessionId }, '[SessionManager] Download concluído')
  })

  logger.info(
    { sessionId, infoHash: torrent.infoHash, file: selectedFileInfo.name },
    '[SessionManager] Sessão criada',
  )

  return {
    sessionId,
    name: torrent.name,
    files: fileInfos,
    selectedFile: {
      index: selectedFileInfo.index,
      name: selectedFileInfo.name,
      size: selectedFileInfo.size,
    },
    streamUrl,
  }
}

/**
 * Retorna session ou lança 404.
 */
export function getSession(sessionId: string): Session {
  const session = sessions.get(sessionId)
  if (!session) {
    throw new AppError(
      `Sessão não encontrada: ${sessionId}`,
      'SESSION_NOT_FOUND',
      404,
    )
  }
  return session
}

/**
 * Retorna o ReadableStream do arquivo selecionado, com suporte a range.
 */
export function createFileStream(
  sessionId: string,
  range?: { start: number; end: number },
): NodeJS.ReadableStream {
  const session = getSession(sessionId)

  // Atualiza última atividade
  session.lastActivityAt = Date.now()

  const torrent = session.torrentRef as TorrentRef
  const file = torrent.files[session.selectedFile.index]

  if (!file) {
    throw new AppError(
      'Arquivo selecionado não encontrado no engine',
      'ENGINE_ERROR',
      503,
    )
  }

  return file.createReadStream(range)
}

/**
 * Encerra a sessão e libera recursos do torrent.
 */
export async function deleteSession(
  sessionId: string,
  logger: FastifyBaseLogger,
): Promise<void> {
  const session = sessions.get(sessionId)
  if (!session) {
    throw new AppError(
      `Sessão não encontrada: ${sessionId}`,
      'SESSION_NOT_FOUND',
      404,
    )
  }

  const torrent = session.torrentRef as TorrentRef
  infoHashToSession.delete(session.infoHash)
  sessions.delete(sessionId)

  await destroyTorrent(torrent, logger)

  logger.info({ sessionId }, '[SessionManager] Sessão deletada')
}

/**
 * Lista todos os sessionIds (útil para debug/health).
 */
export function listSessionIds(): string[] {
  return Array.from(sessions.keys())
}
