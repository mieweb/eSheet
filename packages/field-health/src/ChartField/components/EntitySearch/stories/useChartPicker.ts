/* Copyright (c) 2026 Medical Informatics Engineering, LLC. */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { EntitySearchItem } from '../EntitySearch.js';
import {
  EntitySearchRequestError,
  EntitySearchProtocolError,
  type EntitySearchCapabilities,
  type EntitySearchDetail,
  type EntitySearchRemoteSource,
  type EntitySearchRow,
  type EntitySearchSession,
} from '../entitySearchClient.js';
import {
  type ChartDirectoryClients,
  sameRecord,
  useDirectorySearch,
  type RecordRef,
} from './useDirectorySearch.js';
import { useTemporaryAccess } from './useTemporaryAccess.js';

type OrdinaryGrant = { ref: string; selector?: string };
interface BulkOutcome {
  epoch: number;
  selector?: string;
  total: number;
  failed: string[];
}
type Revocation = OrdinaryGrant & {
  inline?: { epoch: number; reproject: () => Promise<void> };
  failed?: boolean;
};

const directories: EntitySearchRemoteSource[] = ['corporate', 'protected'];
const corporate: EntitySearchRemoteSource[] = ['corporate'];
const noDirectories: EntitySearchRemoteSource[] = [];

function projectionKey(
  record: RecordRef,
  selector: string | undefined,
  revision: number
) {
  return JSON.stringify([record.source, record.ref, selector, revision]);
}

function hasDetail(value: EntitySearchRow): value is EntitySearchDetail {
  return 'canReveal' in value && typeof value.canReveal === 'boolean';
}

function expired(value: EntitySearchRow | EntitySearchSession) {
  return (
    value.expiresAt !== undefined && !(Date.parse(value.expiresAt) > Date.now())
  );
}

/** Keep the form's reference separate from each revocable, server-projected display value. */
export function useChartPicker(
  clients: ChartDirectoryClients,
  onChange?: () => void,
  pendingRowLabel = '…',
  selection?: {
    value?: RecordRef;
    onChange: (value: RecordRef | undefined) => void;
  }
) {
  const [draft, setDraft] = useState('');
  const [localSelection, setLocalSelection] = useState<RecordRef>();
  const selected = selection ? selection.value : localSelection;
  const controlledChange = useRef(selection?.onChange);
  useEffect(() => {
    controlledChange.current = selection?.onChange;
  }, [selection?.onChange]);
  const setSelected = useCallback(
    (value: RecordRef | undefined) =>
      controlledChange.current
        ? controlledChange.current(value)
        : setLocalSelection(value),
    []
  );
  const [projection, setProjection] = useState<{
    key: string;
    value: EntitySearchRow | EntitySearchDetail;
  }>();
  const [readError, setReadError] = useState<string>();
  const [capabilities, setCapabilities] = useState<EntitySearchCapabilities>();
  const [capabilityError, setCapabilityError] = useState(false);
  const [capabilityRevision, setCapabilityRevision] = useState(0);
  const [revocation, setRevocation] = useState<Revocation>();
  const pendingReveal = useRef<OrdinaryGrant | undefined>(undefined);
  const [announced, setAnnounced] = useState<{ ref: string; epoch: number }>();
  const [session, setSession] = useState<EntitySearchSession>();
  const [foreground, setForeground] = useState(
    () =>
      typeof document === 'undefined' || document.visibilityState !== 'hidden'
  );
  const [promptOpen, setPromptOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [bulkEpoch, setBulkEpoch] = useState<number>();
  const [bulkOutcome, setBulkOutcome] = useState<BulkOutcome>();
  const [actionError, setActionError] = useState<false | 'denied' | 'failed'>(
    false
  );
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision((n) => n + 1), []);
  // Cancel late mutations even if the transport has already received their response.
  const notify = useRef(onChange);
  notify.current = onChange;
  const epoch = useRef(0);
  const rowRequest = useRef<AbortController | undefined>(undefined);
  const invalidate = useCallback(() => {
    epoch.current++;
    rowRequest.current?.abort();
  }, []);
  const mutation = useRef(false);
  const {
    sessionRef,
    reveal: grant,
    remask: revoke,
    close,
    status,
  } = useTemporaryAccess(clients);
  const end = useCallback(() => {
    invalidate();
    setSession(undefined);
    pendingReveal.current = undefined;
    setRevocation(undefined);
    setPromptOpen(false);
    setActionError(false);
    setProjection(undefined);
    refresh();
    void close();
  }, [close, refresh, invalidate]);

  useEffect(() => {
    function visibility() {
      const visible = document.visibilityState !== 'hidden';
      setForeground(visible);
      if (!visible) end();
    }
    document.addEventListener('visibilitychange', visibility);
    return () => {
      document.removeEventListener('visibilitychange', visibility);
      invalidate();
      void close();
    };
  }, [end, close, invalidate]);

  useEffect(() => {
    if (!session) return;
    const timer = window.setTimeout(
      end,
      Math.max(0, Date.parse(session.expiresAt) - Date.now())
    );
    return () => window.clearTimeout(timer);
  }, [session, end]);

  const protectedAvailable =
    foreground && status === 'ready' && !revocation?.failed;
  useEffect(() => {
    if (!protectedAvailable) return;
    const abort = new AbortController();
    setCapabilities(undefined);
    setCapabilityError(false);
    void clients.protected.capabilities(abort.signal).then(
      (value) => {
        if (!abort.signal.aborted) setCapabilities(value);
      },
      () => {
        if (!abort.signal.aborted) setCapabilityError(true);
      }
    );
    return () => abort.abort();
  }, [clients, protectedAvailable, capabilityRevision]);
  const policy = protectedAvailable ? capabilities?.sessionPolicy : undefined;
  const invalidSelector = useCallback(() => {
    sessionRef.current = undefined;
    end();
  }, [sessionRef, end]);
  const revokeOrdinary = useCallback(
    async (target: Revocation) => {
      setRevocation(target);
      setActionError(false);
      try {
        // Also waits for a reveal that was requested but had not finished.
        await revoke(target.ref, target.selector);
        if (target.inline?.epoch === epoch.current) {
          try {
            await target.inline.reproject();
          } catch (error) {
            // The revocation succeeded. A query abandoned during its search read
            // has a new projection and does not need a failed-revocation retry.
            if (target.inline.epoch === epoch.current) throw error;
          }
        }
        setRevocation((current) => (current === target ? undefined : current));
      } catch (error) {
        if (
          target.selector &&
          target.selector === sessionRef.current &&
          error instanceof EntitySearchRequestError &&
          error.status === 403
        ) {
          invalidSelector();
        } else {
          setRevocation((current) =>
            current === target ? { ...target, failed: true } : current
          );
        }
      }
    },
    [invalidSelector, revoke, sessionRef]
  );

  const leaveSelection = useCallback(() => {
    invalidate();
    // A finished grant follows its chart until it expires or is explicitly
    // revoked. Withdraw only an unfinished reveal whose selection was abandoned.
    const pending = pendingReveal.current;
    if (pending) {
      pendingReveal.current = undefined;
      void revokeOrdinary(pending);
    }
  }, [invalidate, revokeOrdinary]);
  const searching = foreground && !selected && !!draft.trim();
  const updatingSuggestion =
    searching && revocation?.inline?.epoch === epoch.current;
  const remote = useDirectorySearch(
    clients,
    !searching ? noDirectories : protectedAvailable ? directories : corporate,
    draft.trim(),
    {
      revision: JSON.stringify([
        revision,
        updatingSuggestion ? undefined : revocation?.ref,
      ]),
      refresh,
      sessionId: session?.id,
      invalidateSession: invalidSelector,
    }
  );
  const items: EntitySearchRow[] = [];
  for (const row of remote.items) {
    if (expired(row)) continue;
    if (row.source !== 'protected' || row.ref !== revocation?.ref) {
      items.push(row);
    } else if (updatingSuggestion && !revocation.failed) {
      // Retain the keyboard target while withdrawing the entire former identity.
      items.push({
        ref: row.ref,
        source: row.source,
        state: 'masked',
        label: pendingRowLabel,
        ordinaryAction: 'remask',
      });
    }
  }
  async function refreshSuggestions(ref?: string) {
    const atStart = epoch.current;
    const controller = new AbortController();
    rowRequest.current = controller;
    try {
      await remote.refreshProtected(controller.signal);
      if (ref && !controller.signal.aborted && atStart === epoch.current)
        setAnnounced({ ref, epoch: atStart });
    } finally {
      if (rowRequest.current === controller) rowRequest.current = undefined;
    }
  }
  const selector = selected?.source === 'protected' ? session?.id : undefined;
  const key = selected && projectionKey(selected, selector, revision);
  const readable =
    foreground &&
    (selected?.source !== 'protected' ||
      (protectedAvailable && selected.ref !== revocation?.ref));
  const remoteValue =
    readable &&
    projection &&
    projection.key === key &&
    !expired(projection.value)
      ? projection.value
      : undefined;
  const value = remoteValue;
  const detail =
    remoteValue && hasDetail(remoteValue) ? remoteValue : undefined;

  const edit = useCallback(
    (text: string) => {
      leaveSelection();
      setSelected(undefined);
      setProjection(undefined);
      setActionError(false);
      setReadError(undefined);
      setDraft(text);
      notify.current?.();
    },
    [leaveSelection, setSelected]
  );

  function commit(row: EntitySearchRow) {
    leaveSelection();
    const record = { source: row.source, ref: row.ref };
    const id = row.source === 'protected' ? session?.id : undefined;
    setSelected(record);
    setProjection({ key: projectionKey(record, id, revision), value: row });
    setActionError(false);
    setReadError(undefined);
    notify.current?.();
  }

  function accept(item: EntitySearchItem) {
    const row = items.find((candidate) => sameRecord(candidate, item));
    if (
      row &&
      !(row.source === 'protected' && row.ref === revocation?.ref) &&
      !expired(row)
    )
      commit(row);
  }
  const source = selected?.source;
  const ref = selected?.ref;
  useEffect(() => {
    if (
      !key ||
      !ref ||
      !readable ||
      (source !== 'protected' && source !== 'corporate')
    )
      return;
    const controller = new AbortController();
    const atStart = epoch.current;
    const client = clients[source];
    void client
      .read(ref, selector, controller.signal)
      .then((record) => {
        if (controller.signal.aborted || atStart !== epoch.current) return;
        if (
          !sameRecord(record, { source, ref }) ||
          !hasDetail(record) ||
          expired(record)
        ) {
          setProjection(undefined);
          setReadError(key);
          return;
        }
        setReadError(undefined);
        setProjection({ key, value: record });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || atStart !== epoch.current) return;
        setProjection(undefined);
        if (error instanceof EntitySearchRequestError) {
          if (selector && error.status === 403) {
            invalidSelector();
            return;
          }
          if (error.status === 404 || (!selector && error.status === 403)) {
            edit(draft);
            return;
          }
        }
        setReadError(key);
      });
    return () => controller.abort();
  }, [
    clients,
    key,
    source,
    ref,
    readable,
    selector,
    invalidSelector,
    edit,
    draft,
  ]);
  useEffect(() => {
    if (!remoteValue?.expiresAt) return;
    const timer = window.setTimeout(
      refresh,
      Math.max(0, Date.parse(remoteValue.expiresAt) - Date.now())
    );
    return () => window.clearTimeout(timer);
  }, [remoteValue, refresh]);

  function openPrompt() {
    if (!policy || session || mutation.current) return;
    setActionError(false);
    setPromptOpen(true);
  }
  async function start(reason: string) {
    if (!promptOpen || !policy || mutation.current) return;
    mutation.current = true;
    setBusy(true);
    setActionError(false);
    const atStart = epoch.current;
    try {
      const next = await clients.protected.startSession(reason, policy);
      if (atStart !== epoch.current || expired(next)) {
        // A hidden or unmounted host may already be closing an ordinary grant.
        // Finish that operation before registering the late session for revocation.
        await close();
        sessionRef.current = next.id;
        await close();
        return;
      }
      sessionRef.current = next.id;
      setSession(next);
      setPromptOpen(false);
      refresh();
    } catch (error) {
      if (atStart === epoch.current) {
        setActionError('failed');
        if (error instanceof EntitySearchRequestError && error.status === 409) {
          // The next confirmation must describe the provider's current policy.
          setPromptOpen(false);
          setCapabilities(undefined);
          setCapabilityRevision((n) => n + 1);
        }
      }
    } finally {
      mutation.current = false;
      setBusy(false);
    }
  }
  async function requestGrant(
    target: RecordRef,
    authorization: string | undefined,
    onGranted?: (result: EntitySearchDetail) => void | Promise<void>
  ) {
    const atStart = epoch.current;
    const requested = { ref: target.ref, selector: authorization };
    pendingReveal.current = requested;
    try {
      const result = await grant(target.ref, authorization);
      if (atStart !== epoch.current) return;
      if (
        !sameRecord(target, result) ||
        result.state !== 'visible' ||
        !result.expiresAt ||
        expired(result)
      )
        throw new EntitySearchProtocolError(
          'Invalid ordinary reveal projection'
        );
      await onGranted?.(result);
    } finally {
      if (pendingReveal.current === requested)
        pendingReveal.current = undefined;
    }
  }
  async function reveal(row?: EntitySearchRow) {
    const target = row ?? detail;
    if (
      target?.source !== 'protected' ||
      target.state !== 'masked' ||
      (row ? row.ordinaryAction !== 'reveal' : !detail?.canReveal || !key) ||
      mutation.current ||
      revocation
    )
      return;
    const authorization = row ? session?.id : selector;
    mutation.current = true;
    setBusy(true);
    setActionError(false);
    const atStart = epoch.current;
    try {
      await requestGrant(target, authorization, async (result) => {
        // A suggestion must use the server's search view rather than a detail.
        if (row) await refreshSuggestions(target.ref);
        else if (key) setProjection({ key, value: result });
      });
    } catch (error) {
      if (atStart !== epoch.current) return;
      if (
        authorization &&
        error instanceof EntitySearchRequestError &&
        error.status === 403
      )
        invalidSelector();
      else {
        setActionError(
          error instanceof EntitySearchRequestError && error.status === 403
            ? 'denied'
            : 'failed'
        );
        refresh();
      }
    } finally {
      mutation.current = false;
      setBusy(false);
    }
  }

  const canRemask = !!(
    detail?.source === 'protected' &&
    detail.state === 'visible' &&
    detail.expiresAt &&
    !session?.sessionPolicy.mayRevealIdentity
  );
  function remask() {
    if (!canRemask || !detail || mutation.current) return;
    setProjection(undefined);
    void revokeOrdinary({ ref: detail.ref, selector });
  }
  function applyRowAction(item: EntitySearchRow) {
    if (
      mutation.current ||
      revocation ||
      selected ||
      item.source !== 'protected'
    )
      return;
    const row = remote.items.find((candidate) => sameRecord(candidate, item));
    if (!row || expired(row) || row.ordinaryAction !== item.ordinaryAction)
      return;
    if (row.ordinaryAction === 'reveal' && row.state === 'masked') {
      void reveal(row);
    } else if (row.ordinaryAction === 'remask' && row.state === 'visible') {
      mutation.current = true;
      void revokeOrdinary({
        ref: row.ref,
        selector: session?.id,
        inline: {
          epoch: epoch.current,
          reproject: () => refreshSuggestions(row.ref),
        },
      }).finally(() => {
        mutation.current = false;
      });
    }
  }
  // The client's search() follows every cursor before publishing these rows.
  // Capture distinct source-issued references once, never grow a running batch.
  const eligibleRefs = new Set(
    searching &&
    protectedAvailable &&
    !remote.loading &&
    !remote.failed.includes('protected')
      ? items
          .filter(
            (row) =>
              row.source === 'protected' &&
              row.state === 'masked' &&
              row.ordinaryAction === 'reveal' &&
              !expired(row)
          )
          .map((row) => row.ref)
      : []
  );
  const outcome =
    bulkOutcome?.epoch === epoch.current && bulkOutcome.selector === session?.id
      ? bulkOutcome
      : undefined;
  const failedEligible =
    outcome?.failed.filter((ref) => eligibleRefs.has(ref)) ?? [];

  async function unmaskAll(retryFailed = false) {
    const targets = retryFailed ? failedEligible : Array.from(eligibleRefs);
    if (!targets.length || mutation.current || revocation) return;
    const atStart = epoch.current;
    const selector = session?.id;
    const failed = new Set(retryFailed ? outcome?.failed : targets);
    const total = retryFailed && outcome ? outcome.total : targets.length;
    const report = () =>
      setBulkOutcome({ epoch: atStart, selector, total, failed: [...failed] });
    mutation.current = true;
    setBusy(true);
    setBulkEpoch(atStart);
    setActionError(false);
    setBulkOutcome(undefined);
    try {
      for (const ref of targets) {
        if (epoch.current !== atStart) return;
        if (session && expired(session)) {
          end();
          return;
        }
        try {
          await requestGrant({ source: 'protected', ref }, selector);
          failed.delete(ref);
        } catch (error) {
          if (epoch.current !== atStart) return;
          // The same 403 can mean an individual denial or an invalid selector.
          // Validate the active scope before sending another request under it.
          if (
            selector &&
            error instanceof EntitySearchRequestError &&
            error.status === 403
          )
            await refreshSuggestions();
        }
      }
      if (epoch.current !== atStart) return;
      report();
      await refreshSuggestions();
    } catch (error) {
      if (epoch.current !== atStart) return;
      if (
        selector &&
        error instanceof EntitySearchRequestError &&
        error.status === 403
      )
        invalidSelector();
      else {
        report();
        setActionError('failed');
        refresh();
      }
    } finally {
      mutation.current = false;
      setBusy(false);
      setBulkEpoch(undefined);
    }
  }
  function retryAccess() {
    setActionError(false);
    if (status === 'failed') void close();
    else if (revocation?.failed)
      void revokeOrdinary({ ...revocation, failed: false });
    else if (capabilityError) setCapabilityRevision((n) => n + 1);
    else refresh();
  }
  return {
    query: selected ? value?.label ?? '' : draft,
    selected,
    formReference: value ? selected : undefined,
    detail,
    remote,
    items,
    // Derive announcements from the current projection so re-mask or expiry also
    // removes any name that was previously announced.
    updatedSuggestion:
      announced?.epoch === epoch.current && announced.ref !== revocation?.ref
        ? items.find(
            (row) => row.source === 'protected' && row.ref === announced.ref
          )
        : undefined,
    edit,
    accept,
    refresh,
    session,
    policy,
    promptOpen,
    openPrompt,
    cancelPrompt: () => setPromptOpen(false),
    start,
    end,
    reveal: () => reveal(),
    applyRowAction,
    unmaskAll,
    bulkRunning: bulkEpoch === epoch.current,
    bulkOutcome: outcome,
    bulkEligible: eligibleRefs.size,
    retryEligible: failedEligible.length,
    remask,
    canRemask,
    retryAccess,
    pending:
      busy || status === 'closing' || (!!revocation && !revocation.failed),
    detailLoading: !!selected && readable && !detail && readError !== key,
    revealDenied: actionError === 'denied',
    accessError:
      !!actionError ||
      status === 'failed' ||
      !!revocation?.failed ||
      capabilityError ||
      (!!key && readError === key),
  };
}
