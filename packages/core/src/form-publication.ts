export interface FormRevision {
  revision: number;
  createdBy: string;
  createdAt: string;
}

export interface FormPublicationState<Draft, Revision extends FormRevision> {
  version: number;
  publishedRevision: number;
  draft: Draft | null;
  metadata?: Record<string, unknown>;
  revisions: Revision[];
  history?: FormRevision[];
}

/** Set IDs are 1 to 128 printable ASCII characters, compared byte for byte. */
export interface FormPublicationStore<Draft, Revision extends FormRevision> {
  read(
    setId: string,
    baseline: () => Revision,
    selection?: { revision?: number; history?: boolean }
  ): Promise<FormPublicationState<Draft, Revision>>;
  transact(
    setId: string,
    baseline: () => Revision,
    mutation?: {
      expectedVersion: number;
      /** Only the draft may change. The callback and result include only the baseline and current publication. */
      scope?: 'draft';
      apply: (
        state: FormPublicationState<Draft, Revision>
      ) => void | Promise<void>;
    }
  ): Promise<FormPublicationState<Draft, Revision>>;
}

type Row = Record<string, unknown>;

export interface FormPublicationConnection {
  query(sql: string, values: readonly unknown[]): Promise<readonly Row[]>;
  beginTransaction(): Promise<void>;
  commit(): Promise<void>;
  rollback(): Promise<void>;
  release(): void;
  /** Permanently close the connection without making it available for reuse. */
  discard(): void;
}

export const FORM_PUBLICATION_MYSQL_DDL = [
  `CREATE TABLE IF NOT EXISTS esheet_form (
    set_id VARBINARY(128) NOT NULL,
    form_id VARBINARY(512) NOT NULL,
    edit_version INT UNSIGNED NOT NULL,
    published_revision INT UNSIGNED NOT NULL,
    draft_json LONGTEXT NULL,
    draft_bundle_json LONGTEXT NULL,
    metadata_json LONGTEXT NULL,
    PRIMARY KEY (set_id, form_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS esheet_form_revision (
    set_id VARBINARY(128) NOT NULL,
    form_id VARBINARY(512) NOT NULL,
    revision INT UNSIGNED NOT NULL,
    definition_json LONGTEXT NOT NULL,
    snapshot_json LONGTEXT NOT NULL,
    created_by LONGTEXT GENERATED ALWAYS AS (JSON_UNQUOTE(JSON_EXTRACT(snapshot_json, '$.createdBy'))) STORED,
    created_at LONGTEXT GENERATED ALWAYS AS (JSON_UNQUOTE(JSON_EXTRACT(snapshot_json, '$.createdAt'))) STORED,
    PRIMARY KEY (set_id, form_id, revision)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
] as const;

export function createFormPublicationStore<
  Draft,
  Revision extends FormRevision
>(
  connect: () => Promise<FormPublicationConnection>,
  formId: string,
  codec: {
    decodeDraft: (value: string) => Draft;
    decodeRevision: (value: string) => Revision;
    decodeMetadata?: (value: string) => Record<string, unknown>;
    encodeDraft?: (draft: Draft) => unknown;
    encodeRevision?: (revision: Revision) => Record<string, unknown>;
    encodeMetadata?: (metadata: Record<string, unknown>) => unknown;
    draftDefinition: (draft: Draft) => string;
    revisionDefinition: (revision: Revision) => string;
    staleEdit: () => Error;
  }
): FormPublicationStore<Draft, Revision> {
  if (!formId || [...formId].length > 128 || /\p{Surrogate}/u.test(formId))
    throw new Error('Invalid form ID');
  if (Boolean(codec.encodeMetadata) !== Boolean(codec.decodeMetadata))
    throw new Error(
      'Form metadata encoder and decoder must be provided together'
    );
  const selectState =
    'SELECT edit_version AS version, published_revision, draft_bundle_json AS draft_source, metadata_json FROM esheet_form WHERE set_id = ? AND form_id = ?';
  const selectRevision =
    'SELECT snapshot_json FROM esheet_form_revision WHERE set_id = ? AND form_id = ?';

  function serializeDraft(draft: Draft): string {
    const json = JSON.stringify(
      codec.encodeDraft ? codec.encodeDraft(draft) : draft
    );
    if (json === undefined)
      throw new Error('Form draft must serialize to JSON');
    return json;
  }

  function serializeRevision(revision: Revision): string {
    const { revision: number, createdBy, createdAt } = revision;
    const encoded = codec.encodeRevision
      ? codec.encodeRevision(revision)
      : revision;
    let root = true;
    return JSON.stringify(encoded, (_key, value: unknown) => {
      if (!root) return value;
      // The first replacer call sees the root after any toJSON method runs.
      root = false;
      if (!value || typeof value !== 'object' || Array.isArray(value))
        throw new Error('Form revision must serialize to a JSON object');
      return { ...value, revision: number, createdBy, createdAt };
    });
  }

  function serializeMetadata(metadata: Record<string, unknown>): string {
    const encoded = codec.encodeMetadata
      ? codec.encodeMetadata(metadata)
      : metadata;
    const ancestors = new Set<object>();

    function validate(value: unknown): void {
      if (
        value === null ||
        typeof value === 'string' ||
        typeof value === 'boolean'
      )
        return;
      if (typeof value === 'number') {
        if (Number.isFinite(value) && !Object.is(value, -0)) return;
      } else if (Array.isArray(value)) {
        if (ancestors.has(value))
          throw new Error('Form metadata must not contain cycles');
        if (
          Object.keys(value).length !== value.length ||
          Object.getOwnPropertySymbols(value).length ||
          Object.getOwnPropertyNames(value).length !== value.length + 1
        )
          throw new Error('Form metadata must serialize to JSON');
        ancestors.add(value);
        for (let index = 0; index < value.length; index++) {
          if (!Object.prototype.hasOwnProperty.call(value, index))
            throw new Error('Form metadata must serialize to JSON');
          validate(value[index]);
        }
        ancestors.delete(value);
        return;
      } else if (typeof value === 'object') {
        const prototype = Object.getPrototypeOf(value);
        if (prototype !== Object.prototype && prototype !== null)
          throw new Error('Form metadata must serialize to JSON');
        if (ancestors.has(value))
          throw new Error('Form metadata must not contain cycles');
        const names = Object.getOwnPropertyNames(value);
        if (
          names.length !== Object.keys(value).length ||
          Object.getOwnPropertySymbols(value).length
        )
          throw new Error('Form metadata must serialize to JSON');
        ancestors.add(value);
        for (const name of names)
          validate((value as Record<string, unknown>)[name]);
        ancestors.delete(value);
        return;
      }
      throw new Error('Form metadata must serialize to JSON');
    }

    validate(encoded);
    const json = JSON.stringify(encoded);
    if (json === undefined)
      throw new Error('Form metadata must serialize to JSON');
    return json;
  }

  function formKey(setId: string): [string, string] {
    if (!setId || setId.length > 128 || /[^ -~]/.test(setId))
      throw new Error('Invalid configuration set ID');
    return [setId, formId];
  }

  function selectSnapshots(
    connection: FormPublicationConnection,
    key: [string, string],
    row: Row,
    selection?: { revision?: number }
  ) {
    if (!selection)
      return connection.query(`${selectRevision} ORDER BY revision`, key);
    const wanted = [
      ...new Set([
        1,
        Number(row.published_revision),
        ...(selection.revision ? [selection.revision] : []),
      ]),
    ];
    return connection.query(
      `${selectRevision} AND revision IN (${wanted
        .map(() => '?')
        .join(', ')}) ORDER BY revision`,
      [...key, ...wanted]
    );
  }

  function stateFor(
    row: Row,
    snapshots: readonly Row[]
  ): FormPublicationState<Draft, Revision> {
    return {
      version: Number(row.version),
      publishedRevision: Number(row.published_revision),
      draft:
        row.draft_source == null
          ? null
          : codec.decodeDraft(String(row.draft_source)),
      ...(row.metadata_json == null
        ? {}
        : {
            metadata: codec.decodeMetadata
              ? codec.decodeMetadata(String(row.metadata_json))
              : JSON.parse(String(row.metadata_json)),
          }),
      revisions: snapshots.map((row) =>
        codec.decodeRevision(String(row.snapshot_json))
      ),
    };
  }

  async function inTransaction<T>(
    work: (connection: FormPublicationConnection) => Promise<T>
  ): Promise<T> {
    const connection = await connect();
    let reusable = true;
    try {
      await connection.beginTransaction();
      const result = await work(connection);
      await connection.commit();
      return result;
    } catch (error) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        reusable = false;
        console.error('Form publication rollback failed', rollbackError);
        try {
          connection.discard();
        } catch (discardError) {
          console.error(
            'Form publication connection discard failed',
            discardError
          );
        }
      }
      throw error;
    } finally {
      if (reusable) connection.release();
    }
  }

  async function insertRevision(
    connection: FormPublicationConnection,
    setId: string,
    revision: Revision
  ): Promise<void> {
    await connection.query(
      'INSERT INTO esheet_form_revision (set_id, form_id, revision, definition_json, snapshot_json) VALUES (?, ?, ?, ?, ?)',
      [
        setId,
        formId,
        revision.revision,
        codec.revisionDefinition(revision),
        serializeRevision(revision),
      ]
    );
  }

  const store: FormPublicationStore<Draft, Revision> = {
    async read(setId, baseline, selection = {}) {
      const key = formKey(setId);
      const state = await inTransaction(async (connection) => {
        const [row] = await connection.query(
          `${selectState} LOCK IN SHARE MODE`,
          key
        );
        if (!row) return null;
        const snapshots = await selectSnapshots(
          connection,
          key,
          row,
          selection
        );
        const state = stateFor(row, snapshots);
        if (selection.history) {
          const history = await connection.query(
            'SELECT revision, created_by, created_at FROM esheet_form_revision WHERE set_id = ? AND form_id = ? ORDER BY revision',
            key
          );
          state.history = history.map((row) => ({
            revision: Number(row.revision),
            createdBy: String(row.created_by),
            createdAt: String(row.created_at),
          }));
        }
        return state;
      });
      if (state) return state;
      await store.transact(setId, baseline);
      return store.read(setId, baseline, selection);
    },
    async transact(setId, baseline, mutation) {
      const key = formKey(setId);
      return inTransaction(async (connection) => {
        await connection.query(
          `INSERT INTO esheet_form (set_id, form_id, edit_version, published_revision)
           VALUES (?, ?, 1, 1) ON DUPLICATE KEY UPDATE set_id = set_id`,
          key
        );
        const [row] = await connection.query(`${selectState} FOR UPDATE`, key);
        if (!row)
          throw new Error('Form publication state initialization failed');
        if (mutation && Number(row.version) !== mutation.expectedVersion)
          throw codec.staleEdit();
        const draftOnly = mutation?.scope === 'draft';
        const snapshots = await selectSnapshots(
          connection,
          key,
          row,
          draftOnly ? {} : undefined
        );
        const state = stateFor(row, snapshots);
        if (!state.revisions.length) {
          const first = baseline();
          if (first.revision !== 1)
            throw new Error('Form baseline must be revision 1');
          await insertRevision(connection, setId, first);
          state.revisions.push(first);
        }
        if (mutation) {
          const previousPublication = state.publishedRevision;
          const previousMetadata =
            state.metadata === undefined
              ? undefined
              : serializeMetadata(state.metadata);
          const previousSnapshots = state.revisions.map(
            (revision) =>
              [revision.revision, serializeRevision(revision)] as const
          );
          await mutation.apply(state);
          const metadata =
            state.metadata === undefined
              ? undefined
              : serializeMetadata(state.metadata);
          if (
            state.revisions.length < previousSnapshots.length ||
            previousSnapshots.some(
              ([number, snapshot], index) =>
                state.revisions[index]?.revision !== number ||
                snapshot !== serializeRevision(state.revisions[index])
            )
          )
            throw new Error('Form publication revisions are append-only');
          const appended = state.revisions.slice(previousSnapshots.length);
          if (
            draftOnly &&
            (appended.length ||
              state.publishedRevision !== previousPublication ||
              metadata !== previousMetadata)
          )
            throw new Error('Draft edits cannot change publication state');
          if (
            !state.revisions.some(
              ({ revision }) => revision === state.publishedRevision
            )
          )
            throw new Error('Published revision must exist in form history');
          let lastRevision = previousSnapshots[previousSnapshots.length - 1][0];
          for (const { revision } of appended) {
            if (
              !Number.isInteger(revision) ||
              revision <= lastRevision ||
              revision > 0xffffffff
            )
              throw new Error(
                'New form revisions must be increasing unsigned integers'
              );
            lastRevision = revision;
          }
          state.version = mutation.expectedVersion + 1;
          for (const revision of appended) {
            await insertRevision(connection, setId, revision);
          }
          await connection.query(
            'UPDATE esheet_form SET edit_version = ?, published_revision = ?, draft_json = ?, draft_bundle_json = ?, metadata_json = ? WHERE set_id = ? AND form_id = ?',
            [
              state.version,
              state.publishedRevision,
              state.draft === null ? null : codec.draftDefinition(state.draft),
              state.draft === null ? null : serializeDraft(state.draft),
              metadata ?? null,
              ...key,
            ]
          );
        }
        return state;
      });
    },
  };
  return store;
}
