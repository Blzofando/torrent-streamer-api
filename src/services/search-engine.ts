// ============================================================
// src/services/search-engine.ts
// Wrapper para busca de torrents (Fase 2)
// ============================================================
// @ts-ignore (sem tipos oficiais rápidos)
import TorrentSearch from 'torrent-search-api'
import type { TorrentSearchResult } from '../types/index.js'
import type { FastifyBaseLogger } from 'fastify'

// Habilitar alguns providers públicos por padrão
// Nota: Em produção, alguns podem requerer proxies ou estarem bloqueados.
TorrentSearch.enablePublicProviders()

/**
 * Busca torrents por IMDb ID ou Query de texto.
 * Para Stremio, busca por query "IMDb ID" funciona em muitos providers ou usamos o ID literal.
 */
export async function searchTorrents(
  query: string,
  category: 'Movies' | 'TV' | 'All' = 'All',
  limit = 20,
  logger: FastifyBaseLogger,
): Promise<TorrentSearchResult[]> {
  logger.info({ query, category }, '[SearchEngine] Iniciando busca')

  try {
    // Busca básica
    const results = await TorrentSearch.search(query, category, limit)

    // Filtra apenas os que possuem magnet link ou link disponível
    // (torrent-search-api às vezes retorna apenas o link da página em alguns scrapers)
    const formatted: TorrentSearchResult[] = []

    for (const res of results) {
      try {
        // Resolve o magnet se não estiver presente (alguns providers precisam de step extra)
        const magnet = res.magnet || (await TorrentSearch.getMagnet(res))
        
        if (magnet) {
          formatted.push({
            title: res.title || 'Sem título',
            time: res.time || '',
            size: res.size || 'Desconhecido',
            seeds: parseInt(res.seeds, 10) || 0,
            peers: parseInt(res.peers, 10) || 0,
            magnet,
            desc: res.desc,
            provider: res.provider || 'generic',
          })
        }
      } catch (err) {
        logger.warn({ title: res.title }, '[SearchEngine] Falha ao resolver magnet para item')
      }
    }

    // Ordena por seeds (melhor disponibilidade para streaming)
    return formatted.sort((a, b) => b.seeds - a.seeds)
  } catch (err) {
    logger.error({ err }, '[SearchEngine] Erro durante a busca')
    throw err
  }
}
