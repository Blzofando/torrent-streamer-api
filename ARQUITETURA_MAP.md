# ARQUITETURA_MAP.md — Torrent Streamer API

> Atualizado em: 2026-03-29 | Fase 1 concluída

---

## Visão Geral

API HTTP de streaming de vídeo via BitTorrent, construída com **Node.js 20 LTS + TypeScript strict + Fastify v4 + WebTorrent**.

---

## Estrutura de Diretórios

```
torrent-streamer/
├── src/
│   ├── server.ts                 # Bootstrap: Fastify, CORS, rotas, shutdown
│   ├── routes/
│   │   ├── sessions.ts           # POST /sessions | GET /sessions/:id | DELETE /sessions/:id
│   │   └── stream.ts             # GET /stream/:sessionId (Range requests)
│   ├── services/
│   │   ├── session-manager.ts    # CRUD de sessões + cache em memória + TTL
│   │   ├── torrent-engine.ts     # Wrapper do WebTorrent (singleton client)
│   │   └── file-selector.ts     # Seleção do arquivo de vídeo principal
│   ├── schemas/
│   │   └── session.schema.ts    # Schemas Zod de validação (input + output)
│   └── types/
│       ├── index.ts              # Interfaces do domínio (Session, TorrentFileInfo, etc.)
│       └── webtorrent.d.ts       # Declaração de tipos customizada para webtorrent
├── .env.example                  # Variáveis de ambiente documentadas
├── package.json
├── tsconfig.json
└── ARQUITETURA_MAP.md            # Este arquivo
```

---

## Mapa de Dependências

```
server.ts
  ├── @fastify/cors
  ├── routes/sessions.ts
  │     ├── schemas/session.schema.ts (CreateSessionBodySchema, SessionParamsSchema)
  │     └── services/session-manager.ts (createSession, getSession, deleteSession, AppError)
  ├── routes/stream.ts
  │     ├── schemas/session.schema.ts (SessionParamsSchema)
  │     └── services/session-manager.ts (getSession, createFileStream, AppError)
  └── services/session-manager.ts
        ├── services/torrent-engine.ts (addTorrent, destroyTorrent, getTorrentByInfoHash)
        └── services/file-selector.ts (extractFileInfos, selectFileIndex)

services/torrent-engine.ts
  └── webtorrent (singleton WebTorrent.Instance)

services/session-manager.ts
  ├── Map<sessionId, Session>         — store principal
  └── Map<infoHash, sessionId>        — índice de deduplicação
```

---

## Contratos da API (Fase 1)

| Método | Rota | Descrição |
|--------|------|-----------|
| POST | /sessions | Cria sessão de streaming |
| GET | /sessions/:sessionId | Status da sessão |
| DELETE | /sessions/:sessionId | Encerra sessão |
| GET | /stream/:sessionId | Stream do arquivo (Range support) |
| GET | /health | Health check |
| GET | /test | Painel de testes (apenas em dev) |

---

## Variáveis de Ambiente

| Variável | Padrão | Descrição |
|----------|--------|-----------|
| `PORT` | `3000` | Porta HTTP |
| `HOST` | `0.0.0.0` | Host de bind |
| `NODE_ENV` | `development` | Ambiente |
| `SESSION_TTL_MINUTES` | `30` | TTL de sessões inativas |
| `SESSION_CLEANUP_INTERVAL_SECONDS` | `60` | Intervalo de limpeza |
| `WEBTORRENT_MAX_CONNS` | `55` | Máximo de conexões P2P |
| `DOWNLOAD_DIR` | `{os.tmpdir()}/torrent-streamer` | Diretório de cache |

---

## Regras de Negócio

1. **Deduplicação**: Dois requests para o mesmo magnet reutilizam o mesmo engine (por `infoHash`). Retorna 201 ou 200 se já existir.
2. **Seleção de arquivo**: Prioridade — mp4 > mkv > webm > outros, maior arquivo de cada tipo.
3. **Range requests**: Suporte completo a `bytes=start-end`, `bytes=start-`, retorna 206 Partial Content.
4. **Resiliência de Stream**: Se o cliente desconectar (seek/close/cancel), o readable stream é destruído silenciosamente para evitar "Writable stream closed prematurely".
5. **TTL**: Sessões sem atividade (`lastActivityAt`) por `SESSION_TTL_MINUTES` são destruídas automaticamente.
6. **Camadas**: Routes → Services → Engine. Routes não acessam WebTorrent diretamente.

---

## Fases do Projeto

- **Fase 1** ✅ — API Core (streaming com Range requests)
- **Fase 2** 🔜 — Integração Stremio (busca por imdbId)
- **Fase 3** 🔜 — Produção (Docker, rate limit, auth Bearer, bandwidth control)
