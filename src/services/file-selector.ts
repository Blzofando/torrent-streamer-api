// ============================================================
// src/services/file-selector.ts
// Lógica de seleção do arquivo de vídeo principal de um torrent
// ============================================================
import mime from 'mime-types'
import type { TorrentFileInfo } from '../types/index.js'

/** Extensões de vídeo suportadas, em ordem de preferência */
const VIDEO_EXTENSIONS = ['.mp4', '.mkv', '.webm', '.avi', '.mov', '.m4v', '.ts', '.m2ts']

function isVideoFile(filename: string): boolean {
  const lower = filename.toLowerCase()
  return VIDEO_EXTENSIONS.some((ext) => lower.endsWith(ext))
}

function getMimeType(filename: string): string {
  return mime.lookup(filename) || 'application/octet-stream'
}

/**
 * Extrai meta-informação de todos os arquivos do torrent.
 */
export function extractFileInfos(files: Array<{ name: string; length: number }>): TorrentFileInfo[] {
  return files.map((f, index) => ({
    index,
    name: f.name,
    size: f.length,
    mimeType: getMimeType(f.name),
  }))
}

/**
 * Seleciona o índice do arquivo de vídeo a ser streamado.
 *
 * Regras (em ordem de prioridade):
 * 1. Se `fileIndex` for fornecido explicitamente e for um arquivo de vídeo → usa ele
 * 2. Senão, escolhe o maior arquivo de vídeo (mp4 > mkv > webm > outros)
 * 3. Se nenhum vídeo for encontrado → usa o maior arquivo do torrent
 */
export function selectFileIndex(
  files: Array<{ name: string; length: number }>,
  fileIndex?: number,
): number {
  if (files.length === 0) {
    throw new Error('O torrent não contém arquivos')
  }

  // 1. Índice explícito
  if (fileIndex !== undefined) {
    if (fileIndex < 0 || fileIndex >= files.length) {
      throw new Error(`fileIndex ${fileIndex} fora do intervalo (torrent tem ${files.length} arquivo(s))`)
    }
    return fileIndex
  }

  // 2. Maior arquivo de vídeo por extensão preferida
  const videoFiles = files
    .map((f, idx) => ({ idx, name: f.name, size: f.length }))
    .filter((f) => isVideoFile(f.name))

  if (videoFiles.length > 0) {
    // Ordena por extensão preferida primeiro, depois por tamanho
    videoFiles.sort((a, b) => {
      const extPriorityA = VIDEO_EXTENSIONS.findIndex((e) =>
        a.name.toLowerCase().endsWith(e),
      )
      const extPriorityB = VIDEO_EXTENSIONS.findIndex((e) =>
        b.name.toLowerCase().endsWith(e),
      )
      if (extPriorityA !== extPriorityB) return extPriorityA - extPriorityB
      return b.size - a.size
    })
    return videoFiles[0]!.idx
  }

  // 3. Fallback: maior arquivo
  let maxSize = -1
  let maxIdx = 0
  files.forEach((f, idx) => {
    if (f.length > maxSize) {
      maxSize = f.length
      maxIdx = idx
    }
  })
  return maxIdx
}
