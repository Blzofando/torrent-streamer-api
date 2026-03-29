// ============================================================
// src/schemas/search.schema.ts
// Validação de entrada para buscas (Fase 2)
// ============================================================
import { z } from 'zod'

/** Schema para GET /search */
export const SearchQuerySchema = z.object({
  q: z.string().optional(),
  imdbId: z.string().optional(),
  type: z.enum(['movie', 'series']).optional(),
  season: z.coerce.number().optional(),
  episode: z.coerce.number().optional(),
  limit: z.coerce.number().min(1).max(100).default(20),
}).refine(data => data.q || data.imdbId, {
  message: "Query (q) ou imdbId é obrigatório para busca",
  path: ["q"]
})

export type SearchQuery = z.infer<typeof SearchQuerySchema>
