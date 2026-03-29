// ============================================================
// src/types/index.ts — Interfaces compartilhadas do domínio
// ============================================================

/**
 * Estado da sessão de streaming.
 */
export type SessionStatus = 'connecting' | 'downloading' | 'done' | 'error'

/**
 * Meta-informação de um arquivo dentro do torrent.
 */
export interface TorrentFileInfo {
  index: number
  name: string
  size: number
  mimeType: string
}

/**
 * Dados completos de uma sessão de streaming.
 */
export interface Session {
  sessionId: string
  infoHash: string
  name: string
  files: TorrentFileInfo[]
  selectedFile: {
    index: number
    name: string
    size: number
  }
  streamUrl: string
  status: SessionStatus
  progress: number
  downloadSpeed: number
  uploadSpeed: number
  peers: number
  /** Timestamp em ms de quando a sessão foi criada */
  createdAt: number
  /** Timestamp em ms da última atividade (request de stream) */
  lastActivityAt: number
  /** Quanto tempo (ms) demorou até o primeiro byte estar disponível */
  timeToFirstByte: number | null
  /** Referência interna ao objeto torrent do WebTorrent */
  torrentRef: unknown
}

/**
 * Resultado da rota POST /sessions.
 */
export interface CreateSessionResult {
  sessionId: string
  name: string
  files: TorrentFileInfo[]
  selectedFile: {
    index: number
    name: string
    size: number
  }
  streamUrl: string
}

/**
 * Resultado da rota GET /sessions/:sessionId.
 */
export interface SessionStatus_Response {
  sessionId: string
  status: SessionStatus
  progress: number
  downloadSpeed: number
  uploadSpeed: number
  peers: number
  timeToFirstByte: number | null
}

/**
 * Resultado de um item de busca por torrent.
 */
export interface TorrentSearchResult {
  title: string
  time: string
  size: string
  seeds: number
  peers: number
  magnet: string
  desc?: string
  provider: string
}
