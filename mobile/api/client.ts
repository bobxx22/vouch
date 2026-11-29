import { AppConfig } from '@/constants/app-config'

import type {
  FaucetResult,
  FeedPageDto,
  PersonDto,
  PostKindName,
  PostResponse,
  ProfileDto,
  SupporterDto,
} from './types'

/**
 * The Vouch JSON API (the Next.js route handlers of the web app). The phone reads posts and
 * profiles from it, exactly like the browser does, and never sends it a key or a signature:
 * every payment is a transaction the wallet signs.
 */

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

const TIMEOUT_MS = 25_000

type Query = Record<string, string | number | null | undefined>

function urlOf(path: string, query?: Query): string {
  const pairs = Object.entries(query ?? {})
    .filter(([, value]) => value !== undefined && value !== null && value !== '')
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`)
  return `${AppConfig.apiUrl}${path}${pairs.length > 0 ? `?${pairs.join('&')}` : ''}`
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    const response = await fetch(url, {
      ...init,
      headers: { accept: 'application/json', ...init?.headers },
      signal: controller.signal,
    })
    const body: unknown = await response.json().catch(() => null)
    if (!response.ok) {
      const message =
        body && typeof body === 'object' && 'error' in body && typeof body.error === 'string'
          ? body.error
          : `The server answered ${response.status}.`
      throw new ApiError(response.status, message)
    }
    return body as T
  } catch (error) {
    if (error instanceof ApiError) throw error
    throw new ApiError(0, 'No connection to Vouch. Check the internet and try again.')
  } finally {
    clearTimeout(timer)
  }
}

function get<T>(path: string, query?: Query): Promise<T> {
  return request<T>(urlOf(path, query))
}

function post<T>(path: string, body: unknown): Promise<T> {
  return request<T>(urlOf(path), {
    body: JSON.stringify(body),
    headers: { 'content-type': 'application/json' },
    method: 'POST',
  })
}

export const FEED_PAGE = 8

export const api = {
  /** One page of open posts, newest first. */
  feed(params: { kind?: PostKindName; cursor?: string | null }): Promise<FeedPageDto> {
    return get('/api/feed', { cursor: params.cursor, kind: params.kind, limit: FEED_PAGE, sort: 'new' })
  },
  /** Everything one creator posted, finished posts included. */
  postsBy(creator: string): Promise<FeedPageDto> {
    return get('/api/feed', { creator })
  },
  post(address: string, viewer?: string): Promise<PostResponse> {
    return get(`/api/posts/${address}`, { viewer })
  },
  supporters(address: string): Promise<{ supporters: SupporterDto[] }> {
    return get(`/api/posts/${address}/supporters`)
  },
  /** By `@username` (resolved through the on-chain username record) or by wallet address. */
  profile(handle: string): Promise<{ profile: ProfileDto }> {
    return get(`/api/profiles/${encodeURIComponent(handle)}`)
  },
  searchPeople(q: string): Promise<{ people: PersonDto[] }> {
    return get('/api/search/people', { q })
  },
  suggestedPeople(): Promise<{ people: PersonDto[] }> {
    return get('/api/people/suggested')
  },
  /** Lifetime support of `creator` by `wallet`, read from the on-chain `SupporterStats`. */
  supportOf(wallet: string, creator: string): Promise<{ supportTotal: string | null }> {
    return get(`/api/wallets/${wallet}/support`, { creator })
  },
  /** Sponsored devnet faucet: test USDC, and a little SOL when the wallet has none. */
  faucet(address: string): Promise<FaucetResult> {
    return post('/api/faucet', { address })
  },
  /**
   * "This transaction just confirmed": the server reads it back from the chain and notifies
   * whoever it concerns, so the web app updates live. Proves nothing by itself.
   */
  reportTransaction(signature: string): Promise<unknown> {
    return post('/api/notifications/tx', { signature })
  },
}
