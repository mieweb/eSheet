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
    revisions: new Map<string, Map<number, string>>(),
  };
  let working = committed;
  const query = vi.fn<FormPublicationConnection['query']>(
    async (sql, values) => {
      const key = JSON.stringify(
        sql.startsWith('UPDATE') ? values.slice(4) : values.slice(0, 2)
      );
      if (sql.startsWith('INSERT INTO esheet_form ')) {
        if (!working.forms.has(key))
          working.forms.set(key, {
            version: 1,
            published_revision: 1,
            draft_source: null,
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
        revisions.set(revision, String(values[4]));
        working.revisions.set(key, revisions);
        return [];
      }
      if (
        sql.startsWith('SELECT snapshot_json') ||
        sql.includes('JSON_EXTRACT')
      ) {
        const revisions = [...(working.revisions.get(key) ?? [])].sort(
          ([a], [b]) => a - b
        );
        if (sql.includes('JSON_EXTRACT')) {
          return revisions.map(([revision, json]) => {
            const { createdBy, createdAt }: Revision = JSON.parse(json);
            return { revision, created_by: createdBy, created_at: createdAt };
          });
        }
        return revisions
          .filter(
            ([revision]) =>
              !sql.includes(' IN (') || values.slice(2).includes(revision)
          )
          .map(([, snapshot_json]) => ({ snapshot_json }));
      }
      if (sql.startsWith('UPDATE esheet_form ')) {
        working.forms.set(key, {
          version: Number(values[0]),
          published_revision: Number(values[1]),
          draft_source: values[3],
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
    expect(await storeFor('other').read('Set', baseline)).toEqual(initial);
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
    const { baseline, decodeRevision, store } = fixture();
    for (const n of [2, 3, 4])
      await store.transact('set', baseline, {
        expectedVersion: n - 1,
        apply: publish(n),
      });
    decodeRevision.mockClear();

    const state = await store.read('set', baseline, {
      revision: 2,
      history: true,
    });

    expect(state.revisions).toEqual([snapshot(1), snapshot(2), snapshot(4)]);
    expect(decodeRevision).toHaveBeenCalledTimes(3);
    expect(state.history).toEqual(
      [1, 2, 3, 4].map((n) => {
        const { revision, createdBy, createdAt } = snapshot(n);
        return { revision, createdBy, createdAt };
      })
    );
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
    ).rejects.toThrow('Draft edits cannot change publications');
    expect(await store.read('set', baseline)).toEqual(updated);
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
