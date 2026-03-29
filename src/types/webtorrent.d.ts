// Declaração de tipo para o módulo webtorrent (CommonJS com namespace)
declare namespace WebTorrent {
  interface TorrentFile {
    name: string
    length: number
    createReadStream(opts?: { start?: number; end?: number }): NodeJS.ReadableStream
    deselect(): void
    select(): void
  }

  interface Torrent {
    infoHash: string
    name: string
    files: TorrentFile[]
    progress: number
    downloadSpeed: number
    uploadSpeed: number
    numPeers: number
    destroy(cb?: (err?: Error | null) => void): void
    on(event: string, listener: (...args: unknown[]) => void): this
    once(event: string, listener: (...args: unknown[]) => void): this
    off(event: string, listener: (...args: unknown[]) => void): this
  }

  interface Options {
    maxConns?: number
    utp?: boolean
    dht?: boolean | object
    tracker?: boolean | object
    webSeeds?: boolean
  }

  interface TorrentOptions {
    path?: string
    announce?: string[]
    urlList?: string[]
    private?: boolean
    select?: boolean
    destroyStoreOnDestroy?: boolean
  }

  interface Instance {
    torrents: Torrent[]
    add(torrentId: string, opts?: TorrentOptions): Torrent
    add(torrentId: Buffer, opts?: TorrentOptions): Torrent
    remove(infoHash: string, cb?: (err?: Error | null) => void): void
    destroy(cb?: (err?: Error | null) => void): void
    on(event: 'error', listener: (err: Error) => void): this
    on(event: string, listener: (...args: unknown[]) => void): this
  }
}

declare class WebTorrent {
  constructor(opts?: WebTorrent.Options)
}

interface WebTorrentStatic {
  new(opts?: WebTorrent.Options): WebTorrent.Instance
}

declare module 'webtorrent' {
  const WebTorrent: WebTorrentStatic
  export = WebTorrent
}
