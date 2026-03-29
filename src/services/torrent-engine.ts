// ============================================================
// src/services/torrent-engine.ts
// Wrapper do WebTorrent — isola a lib do resto da aplicação
// ============================================================
import WebTorrent from 'webtorrent'
import path from 'path'
import os from 'os'
import type { FastifyBaseLogger } from 'fastify'

// Re-exporta os tipos locais baseados nas interfaces que declaramos
export type TorrentFileRef = WebTorrent.TorrentFile
export type TorrentRef = WebTorrent.Torrent

let clientInstance: WebTorrent.Instance | null = null

function getClient(logger: FastifyBaseLogger): WebTorrent.Instance {
  if (!clientInstance) {
    const maxConns = parseInt(process.env['WEBTORRENT_MAX_CONNS'] ?? '55', 10)
    clientInstance = new (WebTorrent as unknown as new (opts: object) => WebTorrent.Instance)({ maxConns })

    clientInstance.on('error', (err: unknown) => {
      logger.error({ err }, '[WebTorrent] Erro global no cliente')
    })

    logger.info('[WebTorrent] Cliente inicializado')
  }
  return clientInstance
}

function getDownloadDir(): string {
  return (
    process.env['DOWNLOAD_DIR'] ??
    path.join(os.tmpdir(), 'torrent-streamer')
  )
}

/**
 * Adiciona um torrent ao cliente WebTorrent e resolve quando os metadados
 * estiverem disponíveis.
 */
export function addTorrent(
  source: string,
  logger: FastifyBaseLogger,
): Promise<TorrentRef> {
  return new Promise((resolve, reject) => {
    const client = getClient(logger)

    const torrent = client.add(source, {
      path: getDownloadDir(),
    })

    torrent.once('ready', () => {
      logger.info(
        { infoHash: torrent.infoHash, name: torrent.name },
        '[WebTorrent] Torrent pronto',
      )
      resolve(torrent)
    })

    torrent.once('error', (err: unknown) => {
      logger.error({ err, source }, '[WebTorrent] Erro ao adicionar torrent')
      reject(err instanceof Error ? err : new Error(String(err)))
    })
  })
}

/**
 * Retorna o torrent existente pelo infoHash, se houver.
 */
export function getTorrentByInfoHash(
  infoHash: string,
  logger: FastifyBaseLogger,
): TorrentRef | null {
  const client = getClient(logger)
  const found = client.torrents.find((t: TorrentRef) => t.infoHash === infoHash)
  return found ?? null
}

/**
 * Destrói um torrent e libera recursos.
 */
export function destroyTorrent(
  torrent: TorrentRef,
  logger: FastifyBaseLogger,
): Promise<void> {
  return new Promise((resolve) => {
    torrent.destroy((err?: Error | null) => {
      if (err) {
        logger.warn({ err }, '[WebTorrent] Erro ao destruir torrent')
      } else {
        logger.info(
          { infoHash: torrent.infoHash },
          '[WebTorrent] Torrent destruído',
        )
      }
      resolve()
    })
  })
}

/**
 * Encerra o cliente WebTorrent globalmente (usado em shutdown).
 */
export function destroyClient(logger: FastifyBaseLogger): Promise<void> {
  return new Promise((resolve) => {
    if (!clientInstance) {
      resolve()
      return
    }
    clientInstance.destroy((err?: Error | null) => {
      if (err) logger.warn({ err }, '[WebTorrent] Erro ao destruir cliente')
      clientInstance = null
      resolve()
    })
  })
}
