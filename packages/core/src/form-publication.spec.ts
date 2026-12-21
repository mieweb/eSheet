import { describe, expect, it, vi } from 'vitest';
import {
  createFormPublicationStore,
  type FormPublicationConnection,
  type FormPublicationState,
  type FormRevision,
} from './form-publication.js';

type Revision = FormRevision & { definition: { label: string } };
type State = FormPublicationState<string, Revision>;
type FormRow = {
  version: number;
  published_revision: number;
  draft_source: unknown;
  metadata_json?: unknown;
};
type RevisionRow = {
  snapshot_json: string;
  created_by: string;
  created_at: string;
};

function snapshot(revision: number): Revision {
  return {
    revision,
    createdBy: 'test',
    createdAt: '2026-01-01T00:00:00.000Z',
    definition: { label: `Revision ${revision}` },
  };
}

function fixture() {
  let committed = {
    forms: new Map<string, FormRow>(),
    revisions: new Map<string, Map<number, RevisionRow>>(),
  };
  let working = committed;
  const query = vi.fn<FormPublicationConnection['query']>(
    async (sql, values) => {
      const key = JSON.stringify(
        sql.startsWith('UPDATE') ? values.slice(-2) : values.slice(0, 2)
      );
      if (sql.startsWith('INSERT INTO esheet_form ')) {
        if (!working.forms.has(key))
          working.forms.set(key, {
            version: 1,
            published_revision: 1,
            draft_source: null,
            metadata_json: null,
          });
        return [];
      }
      if (sql.startsWith('SELECT edit_version')) {
        const row = working.forms.get(key);
        return row ? [row] : [];
      }
      if (sql.startsWith('INSERT INTO esheet_form_revision ')) {
        const revisions = working.revisions.get(key) ?? new Map();
        const revision = Number(values[2]);
        if (revisions.has(revision)) throw new Error('Duplicate revision');
        const snapshot_json = String(values[4]);
        const { createdBy, createdAt }: FormRevision =
          JSON.parse(snapshot_json);
        revisions.set(revision, {
          snapshot_json,
          created_by: createdBy,
          created_at: createdAt,
        });
        working.revisions.set(key, revisions);
        return [];
      }
      if (
        sql.startsWith('SELECT snapshot_json') ||
        sql.startsWith('SELECT revision, created_by, created_at')
      ) {
        const revisions = [...(working.revisions.get(key) ?? [])].sort(
          ([a], [b]) => a - b
        );
        if (sql.startsWith('SELECT revision, created_by, created_at')) {
          return revisions.map(([revision, { created_by, created_at }]) => ({
            revision,
            created_by,
            created_at,
          }));
        }
        return revisions
          .filter(
            ([revision]) =>
              !sql.includes(' IN (') || values.slice(2).includes(revision)
          )
          .map(([, { snapshot_json }]) => ({ snapshot_json }));
      }
      if (sql.startsWith('UPDATE esheet_form ')) {
        working.forms.set(key, {
          version: Number(values[0]),
          published_revision: Number(values[1]),
          draft_source: values[3],
          metadata_json: values[4],
        });
        return [];
      }
      throw new Error(`Unexpected SQL: ${sql}`);
    }
  );
  const connection = {
    query,
    beginTransaction: vi.fn(async () => {
      working = structuredClone(committed);
    }),
    commit: vi.fn(async () => {
      committed = working;
    }),
    rollback: vi.fn(async () => {
      working = committed;
    }),
    release: vi.fn(),
    discard: vi.fn(),
  } satisfies FormPublicationConnection;
  const baseline = vi.fn(() => snapshot(1));
  const stale = new Error('Stale edit');
  const decodeRevision = vi.fn((value: string): Revision => JSON.parse(value));
  const storeFor = (formId: string) =>
    createFormPublicationStore(async () => connection, formId, {
      decodeDraft: (value): string => JSON.parse(value),
      decodeRevision,
      draftDefinition: JSON.stringify,
      revisionDefinition: (revision) => JSON.stringify(revision.definition),
      staleEdit: () => stale,
    });
  return {
    connection,
    baseline,
    stale,
    decodeRevision,
    storeFor,
    store: storeFor('form'),
  };
}

function publish(revision: number) {
  return (state: State) => {
    state.revisions.push(snapshot(revision));
    state.publishedRevision = revision;
  };
}

describe('form publication store', () => {
  it('initializes once and keeps set and form keys separate', async () => {
    const { baseline, store, storeFor } = fixture();
    const initial = await store.read('Set', baseline);
    expect(initial).toEqual({
      version: 1,
      publishedRevision: 1,
      draft: null,
      revisions: [snapshot(1)],
    });
    expect(await store.read('Set', baseline)).toEqual(initial);
    expect(baseline).toHaveBeenCalledTimes(1);

    await store.transact('Set', baseline, {
      expectedVersion: 1,
      apply: publish(2),
    });
    expect((await store.read('Set', baseline)).publishedRevision).toBe(2);
    expect(await store.read('Set ', baseline)).toEqual(initial);
    expect(await store.read('set', baseline)).toEqual(initial);
    const dotted = storeFor('intake.v1');
    await dotted.transact('Set', baseline, {
      expectedVersion: 1,
      apply: publish(3),
    });
    expect(await storeFor('intáke.v1').read('Set', baseline)).toEqual(initial);
    expect((await dotted.read('Set', baseline)).publishedRevision).toBe(3);
  });

  it('rejects invalid keys for reads and edits before opening a transaction', async () => {
    const { baseline, connection, store } = fixture();
    for (const id of ['', 'a'.repeat(129), 'a\n']) {
      await expect(store.read(id, baseline)).rejects.toThrow(
        'Invalid configuration set ID'
      );
      await expect(store.transact(id, baseline)).rejects.toThrow(
        'Invalid configuration set ID'
      );
    }
    expect(connection.beginTransaction).not.toHaveBeenCalled();
  });

  it('loads only the requested snapshots and can return metadata for all revisions', async () => {
    const { baseline, connection, decodeRevision, store } = fixture();
    for (const n of [2, 3, 4])
      await store.transact('set', baseline, {
        expectedVersion: n - 1,
        apply: publish(n),
      });
    decodeRevision.mockClear();
    connection.query.mockClear();

    const state = await store.read('set', baseline, {
      revision: 2,
      history: true,
    });

    expect(state.revisions).toEqual([snapshot(1), snapshot(2), snapshot(4)]);
    expect(connection.query.mock.calls[0][0]).toMatch(/LOCK IN SHARE MODE$/);
    expect(connection.query.mock.calls[2][0]).toMatch(
      /^SELECT revision, created_by, created_at FROM esheet_form_revision/
    );
    expect(decodeRevision).toHaveBeenCalledTimes(3);
    expect(state.history).toEqual(
      [1, 2, 3, 4].map((n) => {
        const { revision, createdBy, createdAt } = snapshot(n);
        return { revision, createdBy, createdAt };
      })
    );
  });

  it('preserves the original error and discards the connection on rollback failure', async () => {
    const { baseline, connection, stale, store } = fixture();
    const rollbackError = new Error('Connection lost');
    connection.rollback.mockRejectedValueOnce(rollbackError);
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      await expect(
        store.transact('set', baseline, { expectedVersion: 0, apply: vi.fn() })
      ).rejects.toBe(stale);
      expect(log).toHaveBeenCalledWith(
        'Form publication rollback failed',
        rollbackError
      );
      expect(connection.discard).toHaveBeenCalledOnce();
      expect(connection.release).not.toHaveBeenCalled();
    } finally {
      log.mockRestore();
    }
  });

  it('rejects invalid publication pointers and revision order before inserting snapshots', async () => {
    const { baseline, connection, store } = fixture();
    const before = await store.transact('set', baseline);
    connection.query.mockClear();
    await expect(
      store.transact('set', baseline, {
        expectedVersion: 1,
        apply(state) {
          publish(2)(state);
          state.publishedRevision = 3;
        },
      })
    ).rejects.toThrow('Published revision must exist in form history');
    await expect(
      store.transact('set', baseline, {
        expectedVersion: 1,
        apply(state) {
          publish(3)(state);
          publish(2)(state);
        },
      })
    ).rejects.toThrow(
      'New form revisions must be increasing unsigned integers'
    );
    expect(connection.query.mock.calls.map(([sql]) => sql)).not.toContainEqual(
      expect.stringContaining('INSERT INTO esheet_form_revision')
    );
    expect(await store.read('set', baseline)).toEqual(before);
  });

  it('retains revision metadata when default JSON serialization omits it', async () => {
    class Baseline implements Revision {
      revision = 1;
      definition = snapshot(1).definition;
      get createdBy() {
        return 'original author';
      }
      get createdAt() {
        return snapshot(1).createdAt;
      }
      toJSON() {
        return { definition: this.definition };
      }
    }

    const { store } = fixture();
    const baseline = () => new Baseline();
    const state = await store.read('set', baseline, { history: true });
    const { revision, createdBy, createdAt, definition } = baseline();
    expect(state.history).toEqual([{ revision, createdBy, createdAt }]);
    expect(state.revisions).toEqual([
      { revision, createdBy, createdAt, definition },
    ]);
  });

  it('round-trips custom JSON encodings and detects mutations to encoded history', async () => {
    type Entries = Map<string, number>;
    type CustomRevision = FormRevision & { entries: Entries };
    const { connection, stale } = fixture();
    const store = createFormPublicationStore<Entries, CustomRevision>(
      async () => connection,
      'custom',
      {
        encodeDraft: (draft) => [...draft],
        decodeDraft: (json) => new Map(JSON.parse(json)),
        encodeRevision: ({ entries }) => ({ entries: [...entries] }),
        decodeRevision: (json) => {
          const { entries, ...metadata } = JSON.parse(json);
          return { ...metadata, entries: new Map(entries) };
        },
        draftDefinition: () => '{}',
        revisionDefinition: () => '{}',
        staleEdit: () => stale,
      }
    );
    const baseline = () => ({
      ...snapshot(1),
      entries: new Map([['item', 1]]),
    });
    const draft = new Map([['item', 2]]);
    await store.transact('set', baseline, {
      expectedVersion: 1,
      apply(state) {
        state.draft = draft;
      },
    });
    const saved = await store.read('set', baseline, { history: true });
    expect(saved.draft).toEqual(draft);
    expect(saved.revisions[0].entries).toEqual(baseline().entries);
    expect(saved.history).toEqual([
      {
        revision: 1,
        createdBy: snapshot(1).createdBy,
        createdAt: snapshot(1).createdAt,
      },
    ]);
    await expect(
      store.transact('set', baseline, {
        expectedVersion: 2,
        apply(state) {
          state.revisions[0].entries.set('item', 3);
        },
      })
    ).rejects.toThrow('Form publication revisions are append-only');
  });

  it('round-trips custom metadata and rejects lossy JSON metadata', async () => {
    type Metadata = { tags: Map<string, number> };
    const { baseline, connection, stale } = fixture();
    const store = createFormPublicationStore<string, Revision>(
      async () => connection,
      'metadata',
      {
        decodeDraft: (json) => JSON.parse(json),
        decodeRevision: (json) => JSON.parse(json),
        encodeMetadata: (metadata) => ({
          tags: [...(metadata as Metadata).tags],
        }),
        decodeMetadata: (json) => {
          const { tags } = JSON.parse(json);
          return { tags: new Map(tags) };
        },
        draftDefinition: JSON.stringify,
        revisionDefinition: (revision) => JSON.stringify(revision.definition),
        staleEdit: () => stale,
      }
    );
    const tags = new Map([['reviewed', 1]]);
    await store.transact('set', baseline, {
      expectedVersion: 1,
      apply(state) {
        state.metadata = { tags };
      },
    });
    expect((await store.read('set', baseline)).metadata).toEqual({ tags });

    const defaultStore = fixture().store;
    await expect(
      defaultStore.transact('set', baseline, {
        expectedVersion: 1,
        apply(state) {
          state.metadata = { tags };
        },
      })
    ).rejects.toThrow('Form metadata must serialize to JSON');
  });

  it('rejects a stale edit before querying snapshots and rolls back and releases', async () => {
    const { baseline, connection, stale, store } = fixture();
    await store.transact('set', baseline);
    connection.query.mockClear();
    connection.commit.mockClear();
    connection.release.mockClear();
    const apply = vi.fn();

    await expect(
      store.transact('set', baseline, { expectedVersion: 0, apply })
    ).rejects.toBe(stale);

    expect(
      connection.query.mock.calls.some(([sql]) =>
        sql.includes('esheet_form_revision')
      )
    ).toBe(false);
    expect(apply).not.toHaveBeenCalled();
    expect(connection.commit).not.toHaveBeenCalled();
    expect(connection.rollback).toHaveBeenCalledOnce();
    expect(connection.release).toHaveBeenCalledOnce();
  });

  it('saves a draft without querying or decoding unneeded historical snapshots', async () => {
    const { baseline, connection, decodeRevision, store } = fixture();
    for (const n of [2, 3, 4])
      await store.transact('set', baseline, {
        expectedVersion: n - 1,
        apply: publish(n),
      });
    connection.query.mockClear();
    decodeRevision.mockClear();

    const updated = await store.transact('set', baseline, {
      expectedVersion: 4,
      scope: 'draft',
      apply(state) {
        state.draft = 'updated';
      },
    });

    expect(updated).toEqual({
      version: 5,
      publishedRevision: 4,
      draft: 'updated',
      revisions: [snapshot(1), snapshot(4)],
    });
    expect(
      connection.query.mock.calls.filter(([sql]) =>
        sql.startsWith('SELECT snapshot_json')
      )
    ).toEqual([
      [expect.stringContaining('revision IN'), ['set', 'form', 1, 4]],
    ]);
    expect(decodeRevision).toHaveBeenCalledTimes(2);
    expect(await store.read('set', baseline)).toEqual(updated);
    await expect(
      store.transact('set', baseline, {
        expectedVersion: 5,
        scope: 'draft',
        apply: publish(5),
      })
    ).rejects.toThrow('Draft edits cannot change publication state');
    expect(await store.read('set', baseline)).toEqual(updated);
  });

  it('rejects metadata changes in draft-only transactions', async () => {
    const { baseline, store } = fixture();
    const initialized = await store.transact('set', baseline, {
      expectedVersion: 1,
      apply(state) {
        state.metadata = { tags: ['original'] };
      },
    });

    await expect(
      store.transact('set', baseline, {
        expectedVersion: 2,
        scope: 'draft',
        apply(state) {
          (state.metadata as { tags: string[] }).tags.push('changed');
          state.draft = 'updated';
        },
      })
    ).rejects.toThrow('Draft edits cannot change publication state');
    expect(await store.read('set', baseline)).toEqual(initialized);
  });

  it.each<[string, (state: State) => void]>([
    [
      'edit',
      (state) => {
        state.revisions[0].definition.label = 'changed';
      },
    ],
    [
      'remove',
      (state) => {
        state.revisions.pop();
      },
    ],
    [
      'prepend',
      (state) => {
        state.revisions.unshift(snapshot(3));
      },
    ],
    [
      'reorder',
      (state) => {
        state.revisions.reverse();
      },
    ],
  ])(
    'rolls back a mutation that tries to %s existing revisions',
    async (_operation, apply) => {
      const { baseline, connection, store } = fixture();
      const before = await store.transact('set', baseline, {
        expectedVersion: 1,
        apply: publish(2),
      });
      connection.release.mockClear();

      await expect(
        store.transact('set', baseline, { expectedVersion: 2, apply })
      ).rejects.toThrow('Form publication revisions are append-only');
      expect(connection.rollback).toHaveBeenCalledOnce();
      expect(connection.release).toHaveBeenCalledOnce();
      expect(await store.read('set', baseline)).toEqual(before);
    }
  );
});
