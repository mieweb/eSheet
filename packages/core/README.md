# @esheet/core

Pure TypeScript foundation for eSheet — types, state management, validation, and conditional logic. **React-free** by design; framework wrappers live in consumer packages.

## Features

- Type system with Zod schemas for full runtime validation
- Vanilla Zustand stores (`FormStore`, `UIStore`) — no React dependency
- Conditional logic engine (comparison operators + safe expression parser)
- Normalization/hydration for flat ↔ nested field conversion
- Field type registry for built-in and custom field types
- Collision-free ID generators

## Installation

```bash
npm install @esheet/core
```

## Key Exports

### Types & Schemas

```ts
import type {
  FieldDefinition,
  FormDefinition,
  FormResponse,
  FieldType,
  FieldOption,
  ConditionalRule,
} from '@esheet/core';

import { formDefinitionSchema, fieldDefinitionSchema } from '@esheet/core';
```

### State Management

```ts
import { createFormStore, createUIStore } from '@esheet/core';

const form = createFormStore();
form.getState().loadDefinition(mySchema);
form.getState().setResponse('fieldId', 'value');

const responses = form.getState().responses; // Record<string, unknown>
```

### Definition-owned initial answers

Choice options can carry `defaultOption: true`. The default stays attached
when its option ID or label is edited, and disappears when the option is
removed. Single-choice fields allow one default; checkbox and multi-select
dropdown fields allow several. Text-answer fields use `defaultAnswer`.
The builder exposes these properties in the field editor, including section
children. Text defaults are preserved when normalizing definitions.

`defaultResponses(definition.pages)` derives response objects using the
options' current IDs and labels. `createFormStore(definition)` and
`store.getState().loadDefinition(definition)` apply these defaults once.
To load saved answers, pass the authoritative response map:
`createFormStore(definition, false, savedResponses)` or
`loadDefinition(definition, savedResponses)`. An explicit empty map means
existing unanswered fields stay blank. Clearing/resetting responses and
editing definitions do not reapply defaults. The renderer follows the same
contract through `initialResponses`.
Supplied response keys are treated as user-edited, protecting saved manual
answers from subsequent calculations; definition-derived defaults remain
eligible for calculation. Builder Code view edits preserve the current
response map.

### Form publication storage

The `@esheet/core/form-publication` subpath provides a MySQL-backed store for
drafts and append-only publication snapshots. Hosts supply a connection,
serialization, validation, and authorization. Initialize new tables with
`FORM_PUBLICATION_MYSQL_DDL`. If you already created the tables from the preview
DDL, migrate the keys to `set_id VARBINARY(128)` and `form_id VARBINARY(512)`
in both tables and add the stored `created_by` and `created_at` columns
from the revision DDL before using this version. `CREATE TABLE IF NOT EXISTS`
does not update existing tables.

Pool adapters must implement `discard()` using their driver's connection
destruction method (for example, mysql2's `destroy()`). The store calls it
instead of releasing the connection back to the pool when rollback fails.

Set IDs are 1 to 128 printable ASCII characters and compare byte for byte.
Form IDs are 1 to 128 Unicode characters, with no case folding or normalization;
use an `utf8mb4` connection. The default encoding is JSON. For values that
do not round-trip through plain JSON, provide deterministic `encodeDraft` and
`encodeRevision` callbacks as needed and matching decoders. Metadata supports
the same pattern through `encodeMetadata` and `decodeMetadata`; plain metadata
must otherwise contain only JSON-compatible values. Revisions must serialize
to JSON objects. The store includes the revision number, author, and creation
time in both default and custom encodings.

Pass `scope: 'draft'` on a transaction mutation that only changes the draft.
The callback and result then include only the baseline and current publication
snapshots, and metadata cannot change in that scope. Omit `scope` for publish
or rollback operations that need full history.

### Selectors

```ts
const field = form.getState().getField('fieldId');
const isVisible = form.getState().isVisible('fieldId');
const isEnabled = form.getState().isEnabled('fieldId');
const isRequired = form.getState().isRequired('fieldId');
const errors = form.getState().getFieldErrors('fieldId');
```

### Builder Actions

```ts
form.getState().addField('text', { parentId: 'sectionId' });
form.getState().updateField('fieldId', { question: 'New text' });
form.getState().removeField('fieldId');
form.getState().moveField('fieldId', 2, 'newParentId');
```

### Field Registry

```ts
import { registerFieldType, getFieldTypeMeta } from '@esheet/core';

registerFieldType({
  type: 'custom',
  label: 'Custom Field',
  category: 'basic',
  defaultProps: { question: 'New custom field' },
});
```

## Architecture

```
@esheet/core
├── types/       # FieldDefinition, FormDefinition, etc.
├── schemas/     # Zod validation schemas
├── stores/      # FormStore (data + actions), UIStore (builder UI state)
├── logic/       # Condition evaluation, expression parser
├── functions/   # normalize, hydrate, ID generators
└── registry/    # Field type metadata registration
```

## Building

Run `pnpm --filter @esheet/core build` to build the library.

## Running unit tests

Run `pnpm --filter @esheet/core test` to execute the unit tests via [Vitest](https://vitest.dev/).
