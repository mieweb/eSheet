/* Copyright (c) 2026 Medical Informatics Engineering, LLC. */
import type { EntitySearchItem } from './EntitySearch.js';

export type EntitySearchRemoteSource = 'corporate' | 'protected';
export interface EntitySearchSessionPolicy {
  discoveryScope: 'myPartitions' | 'enterprise' | 'normal';
  mayRevealIdentity: boolean;
}
export interface EntitySearchSession {
  id: string;
  expiresAt: string;
  sessionPolicy: EntitySearchSessionPolicy;
}
export interface EntitySearchCapabilities {
  supportsNormalReveal: boolean;
  sessionPolicy: EntitySearchSessionPolicy | null;
}
export interface EntitySearchRow extends EntitySearchItem {
  /** Permitted ordinary action on this search result. The provider rechecks it on mutation. */
  ordinaryAction?: 'reveal' | 'remask';
}
export interface EntitySearchDetail
  extends Omit<EntitySearchRow, 'ordinaryAction'> {
  role?: string;
  company?: string;
  notes?: string[];
  phone?: string;
  email?: string;
  appointment?: string;
  complaint?: string;
  canReveal: boolean;
}
export interface EntitySearchPage {
  items: EntitySearchRow[];
  nextCursor?: string;
}
export interface EntitySearchPageOptions {
  cursor?: string;
  pageSize?: number;
  session?: string;
  signal?: AbortSignal;
}

export type EntitySearchClient = ReturnType<typeof createEntitySearchClient>;

/** A provider returned a response that cannot be followed by the client. */
export class EntitySearchProtocolError extends Error {
  override name = 'EntitySearchProtocolError';
}

export const directoryBaseUrl = '/api/entity-search';
export const sessionHeader = 'X-Break-Glass-Session';

export class EntitySearchRequestError extends Error {
  override name = 'EntitySearchRequestError';

  constructor(public readonly status: number) {
    super(`Directory request failed (${status})`);
  }
}

/** One instance per source. Authentication belongs to the host's HTTP context. */
export function createEntitySearchClient(
  source: EntitySearchRemoteSource,
  baseUrl = directoryBaseUrl,
  bearerToken?: string
) {
  const root = `${baseUrl.replace(/\/$/, '')}/${source}`;
  async function request<T>(
    path: string,
    {
      session,
      body,
      method = 'GET',
      signal,
    }: {
      session?: string;
      body?: unknown;
      method?: string;
      signal?: AbortSignal;
    } = {}
  ): Promise<T> {
    const headers = new globalThis.Headers();
    if (bearerToken) headers.set('Authorization', `Bearer ${bearerToken}`);
    if (body !== undefined) headers.set('Content-Type', 'application/json');
    if (session) headers.set(sessionHeader, session);
    const response = await fetch(root + path, {
      method,
      redirect: 'error',
      headers,
      signal,
      cache: 'no-store',
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!response.ok) throw new EntitySearchRequestError(response.status);
    if (response.status === 204) return undefined as T;
    return response.json() as Promise<T>;
  }
  const entity = (ref: string) => `/entities/${encodeURIComponent(ref)}`;
  function searchPage(query: string, options: EntitySearchPageOptions = {}) {
    const { cursor, pageSize, session, signal } = options;
    return request<EntitySearchPage>('/search', {
      method: 'POST',
      body: { q: query, cursor, pageSize },
      session,
      signal,
    });
  }
  return {
    capabilities: (signal?: AbortSignal) =>
      request<EntitySearchCapabilities>('/capabilities', { signal }),
    searchPage,
    async search(query: string, session?: string, signal?: AbortSignal) {
      const rows: EntitySearchRow[] = [];
      const seenCursors = new Set<string>();
      let cursor: string | undefined;
      do {
        const page = await searchPage(query, { cursor, session, signal });
        rows.push(...page.items);
        cursor = page.nextCursor;
        if (cursor) {
          if (seenCursors.has(cursor)) {
            throw new EntitySearchProtocolError(
              'Directory returned a repeated search cursor'
            );
          }
          seenCursors.add(cursor);
        }
      } while (cursor);
      return rows;
    },
    read: (ref: string, session?: string, signal?: AbortSignal) =>
      request<EntitySearchDetail>(entity(ref), { session, signal }),
    reveal: (ref: string, session?: string) =>
      request<EntitySearchDetail>(`${entity(ref)}/reveal`, {
        method: 'POST',
        session,
      }),
    remask: (ref: string, session?: string) =>
      request<EntitySearchDetail>(`${entity(ref)}/reveal`, {
        method: 'DELETE',
        session,
      }),
    startSession: (
      justification: string,
      confirmedPolicy: EntitySearchSessionPolicy
    ) =>
      request<EntitySearchSession>('/break-glass-sessions', {
        method: 'POST',
        body: { justification, confirmedPolicy },
      }),
    endSession: (id: string) =>
      request<void>(`/break-glass-sessions/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      }),
  };
}
