/* Copyright (c) 2026 Medical Informatics Engineering, LLC. */
import { useEffect, useRef, useState } from 'react';
import {
  type EntitySearchClient,
  EntitySearchRequestError,
  type EntitySearchRow,
  type EntitySearchRemoteSource,
} from '../entitySearchClient.js';
import type { EntitySearchItem } from '../EntitySearch.js';

export type ChartDirectoryClients = Record<
  EntitySearchRemoteSource,
  Omit<EntitySearchClient, 'searchPage'>
>;

export type RecordRef = Pick<EntitySearchItem, 'source' | 'ref'>;

export function sameRecord(a: RecordRef, b: RecordRef) {
  return a.source === b.source && a.ref === b.ref;
}

type RemoteResult = {
  requestKey: string;
  items: EntitySearchRow[];
  failed: EntitySearchRemoteSource[];
};

function unexpiredRows(rows: EntitySearchRow[]) {
  const now = Date.now();
  return rows.filter(
    (row) => row.expiresAt === undefined || Date.parse(row.expiresAt) > now
  );
}

export function useDirectorySearch(
  clients: ChartDirectoryClients,
  sources: EntitySearchRemoteSource[],
  query: string,
  {
    bookmarks,
    sessionId,
    revision,
    refresh,
    invalidateSession,
  }: {
    bookmarks?: RecordRef[];
    sessionId?: string;
    revision: string | number;
    refresh: () => void;
    invalidateSession?: () => void;
  }
) {
  const [result, setResult] = useState<RemoteResult>();
  const activeSearch = useRef<
    { key: string; protectedRows?: EntitySearchRow[] } | undefined
  >(undefined);
  const requestKey = JSON.stringify([
    sources,
    query,
    sessionId,
    revision,
    bookmarks,
  ]);
  useEffect(() => {
    // Repeating a previous query must obtain a fresh authorization projection.
    setResult(undefined);
    const search: NonNullable<typeof activeSearch.current> = {
      key: requestKey,
    };
    activeSearch.current = search;
    if (sources.length === 0) return;
    const controller = new AbortController();
    const readSource = async (source: EntitySearchRemoteSource) => {
      const selector = source === 'protected' ? sessionId : undefined;
      try {
        const items = await clients[source].search(
          query,
          selector,
          controller.signal
        );
        return {
          items: bookmarks
            ? items.filter((row) => bookmarks.some((b) => sameRecord(b, row)))
            : items,
        };
      } catch (error) {
        if (
          !controller.signal.aborted &&
          selector &&
          error instanceof EntitySearchRequestError &&
          error.status === 403
        ) {
          invalidateSession?.();
        }
        return { items: [], failed: source };
      }
    };
    void Promise.all(sources.map(readSource)).then((pages) => {
      if (controller.signal.aborted) return;
      setResult({
        requestKey,
        items: unexpiredRows(
          pages.flatMap((page, index) =>
            sources[index] === 'protected' && search.protectedRows
              ? search.protectedRows
              : page.items
          )
        ),
        failed: pages.flatMap((page) =>
          page.failed && !(page.failed === 'protected' && search.protectedRows)
            ? [page.failed]
            : []
        ),
      });
    });
    return () => controller.abort();
  }, [
    clients,
    requestKey,
    query,
    sources,
    sessionId,
    bookmarks,
    invalidateSession,
  ]);

  const current =
    sources.length > 0 && result?.requestKey === requestKey
      ? result
      : undefined;
  useEffect(() => {
    if (!current) return;
    const deadlines = current.items.flatMap((row) =>
      row.expiresAt ? [Date.parse(row.expiresAt)] : []
    );
    if (!deadlines.length) return;
    const timeout = window.setTimeout(
      refresh,
      Math.max(0, Math.min(...deadlines) - Date.now())
    );
    return () => window.clearTimeout(timeout);
  }, [current, refresh]);
  async function refreshProtected(signal: AbortSignal) {
    // The mutation returns a detail. Only a new search can authorize the visible
    // suggestions, including records the provider has since removed or reordered.
    const rows = await clients.protected.search(query, sessionId, signal);
    if (signal.aborted) return;
    const permitted = rows.filter(
      (row) =>
        row.source === 'protected' &&
        (!bookmarks || bookmarks.some((bookmark) => sameRecord(bookmark, row)))
    );
    const search = activeSearch.current;
    if (!search || search.key !== requestKey) {
      // A deadline may have restarted this query while its mutation was pending.
      refresh();
      return;
    }
    // A slower initial search must also use this newer protected projection.
    search.protectedRows = permitted;
    setResult((previous) => {
      if (!previous || previous.requestKey !== requestKey || signal.aborted)
        return previous;
      return {
        ...previous,
        failed: previous.failed.filter((source) => source !== 'protected'),
        items: unexpiredRows(
          sources.flatMap((source) =>
            source === 'protected'
              ? permitted
              : previous.items.filter((row) => row.source === source)
          )
        ),
      };
    });
  }
  return {
    refreshProtected,
    items: current?.items ?? [],
    failed: current?.failed ?? [],
    loading: sources.length > 0 && !current,
  };
}
