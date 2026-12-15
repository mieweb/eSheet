# Custom

Use custom field types when built-in fields are not enough for your workflow.

## When To Use

- You need a domain-specific input or visualization.
- You need custom answer serialization.
- You need custom behavior in both builder and renderer.

## How To Implement

- Define metadata (label, category, answer type, and defaults).
- Provide the field component implementation.
- Register it with your builder and renderer setup.

## Available Custom Field Docs

- [autocomplete](./custom/autocomplete)
- [kerebron](./custom/kerebron)

### ChartField (`chartField`)

Use the Health Field Pack's `chartField` field to pick the chart a form is
about. Use ordinary autocomplete for choices that are not identities, such as
locations. Register the field before mounting Builder or Renderer:

```tsx
import { registerChartFieldType } from '@esheet/field-health';

registerChartFieldType({
  clients: { corporate: corporateDirectory, protected: protectedDirectory },
});
```

Or pass the same options under `chartField` to `registerHealthFieldTypes`.
The Health Field Pack renders the ported ChartField, including its EntitySearch
picker. The `clients` provide authorized search, detail, and temporary-access
operations. Providers must enforce access on each operation and return only
the permitted projection; the field is not an authorization boundary. Without a
configured picker, Builder still lists the field and the renderer reports that
the picker is not configured.

```yaml
- id: patient
  fieldType: chartField
  question: Patient
  required: true
```

The answer is a JSON string containing only `{ source, ref }`. Use a durable
reference, not a transient search token. The host resolves the display label
under current permissions on reopen and should reauthorize the reference on
submit. Do not persist chart demographics or grant tokens in this field. If
the caller or permissions change during a form session, reset the picker with
the new directory context. This field does not itself grant emergency access
or automatically populate other fields.

To try it locally, start the eSheet demo with `pnpm --filter @esheet/demo dev`
and open **Builder → Build → Selection Fields → ChartField** to add it to
your form. Switch to **Preview** and search for Jordan, Casey, or Avery. The
demo includes the Search guide, masked results, Add Contact, and simulated
Break Glass under More options. You can also open **Renderer → Load example… →
ChartField** to submit a selection and see the stored reference.

The demo bundles a small fictional directory inside eSheet. It does not need
a sibling checkout, directory API, or service worker. Contacts added in the
demo are stored in memory for the mounted picker only. The demo's temporary
access applies only to fictional records.

For the full registration API and examples, see:

- [Advanced: Custom Field Types](../advanced/custom-field-types)
