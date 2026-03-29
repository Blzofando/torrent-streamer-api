// ============================================================
// src/routes/search.ts
// GET /search?q=... — busca de torrents para a Fase 2 (Stremio)
// ============================================================
import type { FastifyPluginAsync } from 'fastify'
import { SearchQuerySchema } from '../schemas/search.schema.js'
import { searchTorrents } from '../services/search-engine.js'

const searchRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get('/search', async (request, reply) => {
    // Validação
    const parseResult = SearchQuerySchema.safeParse(request.query)
    if (!parseResult.success) {
      return reply.status(400).send({
        error: parseResult.error.errors.map((e) => e.message).join('; '),
        code: 'VALIDATION_ERROR',
      })
    }

    const { q, imdbId, type, season, episode, limit } = parseResult.data

    // Construção da query de busca
    let finalQuery = q ?? ''
    
    // Se tiver imdbId, podemos usar o ID como query (maioria dos trackers suporta o literal "tt12345")
    if (imdbId) {
      finalQuery = `"${imdbId}"` // Usar aspas para busca exata se possível
      if (season !== undefined && episode !== undefined) {
        finalQuery += ` s${String(season).padStart(2, '0')}e${String(episode).padStart(2, '0')}`
      }
    }

    // Tradução da categoria
    const category: 'Movies' | 'TV' | 'All' = type === 'movie' ? 'Movies' : (type === 'series' ? 'TV' : 'All')

    try {
      const results = await searchTorrents(finalQuery, category, limit, request.log)
      return reply.status(200).send({
        query: finalQuery,
        results,
        count: results.length,
      })
    } catch (err) {
      request.log.error({ err }, '[SearchRoutes] Erro interno de busca')
      return reply.status(502).send({
        error: 'Erro ao consultar provedores de busca',
        code: 'SEARCH_PROVIDER_ERROR',
      })
    }
  })
}

export default searchRoutes
