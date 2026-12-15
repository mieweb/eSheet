/* Copyright (c) 2026 Medical Informatics Engineering, LLC. */
import { useCallback, useRef, useState } from 'react';
import type { ChartDirectoryClients } from './useDirectorySearch.js';

/** Retain only the references needed to revoke the host's temporary authorizations. */
export function useTemporaryAccess(clients: ChartDirectoryClients) {
  const sessionRef = useRef<string | undefined>(undefined);
  const ordinary = useRef(new Map<string, Promise<unknown>>());
  const inFlight = useRef<Promise<void> | undefined>(undefined);
  const [status, setStatus] = useState<'ready' | 'closing' | 'failed'>('ready');

  const reveal = useCallback(
    (ref: string, sessionId?: string) => {
      const request = clients.protected.reveal(ref, sessionId);
      // Even a dropped response could have installed the grant on the service.
      ordinary.current.set(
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
    if (!session && !grants.length) return Promise.resolve();
    setStatus('closing');
    const task = (async () => {
      try {
        // An Unmask already in transit must settle before its corresponding revocation.
        await Promise.all(grants.map(([, pending]) => pending));
        if (session) {
          await clients.protected.endSession(session);
          sessionRef.current = undefined;
          ordinary.current.clear();
        } else {
          const revocations = await Promise.allSettled(
            grants.map(async ([ref]) => {
              await clients.protected.remask(ref);
              ordinary.current.delete(ref);
            })
          );
          if (revocations.some((result) => result.status === 'rejected')) {
            setStatus('failed');
            return;
          }
        }
        setStatus('ready');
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
      const request = Promise.resolve(ordinary.current.get(ref)).then(() =>
        clients.protected.remask(ref, sessionId)
      );
      // End/unmount must wait for this mutation too. If it fails, retain the
      // reference so closing the host can still revoke the corresponding grant.
      const settled = request.catch(() => undefined);
      ordinary.current.set(ref, settled);
      return request.then((value) => {
        if (ordinary.current.get(ref) === settled) ordinary.current.delete(ref);
        return value;
      });
    },
    [clients]
  );
  return { sessionRef, reveal, remask, close, status };
}
