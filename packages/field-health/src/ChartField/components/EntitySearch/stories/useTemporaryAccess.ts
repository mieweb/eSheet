/* Copyright (c) 2026 Medical Informatics Engineering, LLC. */
import { useCallback, useRef, useState } from 'react';
import type { ChartDirectoryClients } from './useDirectorySearch.js';

/** Retain only the references needed to revoke the host's temporary authorizations. */
export function useTemporaryAccess(clients: ChartDirectoryClients) {
  const sessionRef = useRef<string | undefined>(undefined);
  const ordinary = useRef(new Map<string, Promise<unknown>>());
  const scoped = useRef(new Map<string, Promise<unknown>>());
  const inFlight = useRef<Promise<void> | undefined>(undefined);
  const [status, setStatus] = useState<'ready' | 'closing' | 'failed'>('ready');

  const reveal = useCallback(
    (ref: string, sessionId?: string) => {
      const request = clients.protected.reveal(ref, sessionId);
      // Even a dropped response could have installed the grant on the service.
      const grants = sessionId ? scoped.current : ordinary.current;
      grants.set(
        ref,
        request.catch(() => undefined)
      );
      return request;
    },
    [clients]
  );

  const close = useCallback((): Promise<void> => {
    if (inFlight.current) return inFlight.current;
    const session = sessionRef.current;
    const grants = Array.from(ordinary.current);
    if (!session && !grants.length && !scoped.current.size)
      return Promise.resolve();
    setStatus('closing');
    const task = (async () => {
      try {
        // An Unmask already in transit must settle before its corresponding revocation.
        await Promise.all([
          ...grants.map(([, pending]) => pending),
          ...scoped.current.values(),
        ]);
        const revocations = grants.map(async ([ref, pending]) => {
          if (ordinary.current.get(ref) !== pending) return;
          await clients.protected.remask(ref);
          if (ordinary.current.get(ref) === pending)
            ordinary.current.delete(ref);
        });
        if (session) {
          revocations.push(
            (async () => {
              await clients.protected.endSession(session);
              sessionRef.current = undefined;
              scoped.current.clear();
            })()
          );
        } else {
          // A rejected session selector is already invalid.
          scoped.current.clear();
        }
        const results = await Promise.allSettled(revocations);
        setStatus(
          results.some((result) => result.status === 'rejected')
            ? 'failed'
            : 'ready'
        );
      } catch {
        setStatus('failed');
      } finally {
        inFlight.current = undefined;
      }
    })();
    inFlight.current = task;
    return task;
  }, [clients]);
  const remask = useCallback(
    (ref: string, sessionId?: string) => {
      const grants = sessionId ? scoped.current : ordinary.current;
      const request = Promise.resolve(grants.get(ref)).then(() =>
        clients.protected.remask(ref, sessionId)
      );
      // End/unmount must wait for this mutation too. If it fails, retain the
      // reference so closing the host can still revoke the corresponding grant.
      const settled = request.catch(() => undefined);
      grants.set(ref, settled);
      return request.then((value) => {
        if (grants.get(ref) === settled) grants.delete(ref);
        return value;
      });
    },
    [clients]
  );
  return { sessionRef, reveal, remask, close, status };
}
