import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react';
import { useState } from 'react';
import { EntitySearchRequestError } from './ChartField/components/EntitySearch/entitySearchClient.js';
import { useTemporaryAccess } from './ChartField/components/EntitySearch/stories/useTemporaryAccess.js';
import {
  useKeyboardInset,
  KEYBOARD_INSET_VAR,
} from './ChartField/hooks/useKeyboardInset.js';
import {
  formDefinitionSchema,
  normalizeDefinition,
  validateForm,
  type FieldComponentProps,
} from '@esheet/core';
import type {
  AllergyManagerProps,
  MedicationReconciliationProps,
} from '@mieweb/ui';
import {
  AllergyListField,
  ChartField,
  type ChartFieldOptions,
  CodeLookup,
  MedicationListField,
  registerHealthFieldTypes,
} from './index.js';

const codeLookup = {
  component: () => null,
  indexUrl: '/codify',
};

const mocks = vi.hoisted(() => ({
  allergyManager: vi.fn<(props: AllergyManagerProps) => React.ReactNode>(
    () => null
  ),
  medicationReconciliation: vi.fn<
    (props: MedicationReconciliationProps) => React.ReactNode
  >(() => null),
  registerCustomFieldTypes: vi.fn(),
}));

vi.mock('@mieweb/ui', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@mieweb/ui')>()),
  AllergyManager: mocks.allergyManager,
  MedicationEditor: vi.fn(() => null),
  MedicationReconciliation: mocks.medicationReconciliation,
}));

vi.mock('@esheet/fields', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@esheet/fields')>();
  return {
    ...actual,
    registerCustomFieldTypes: (
      entries: Parameters<typeof actual.registerCustomFieldTypes>[0]
    ) => {
      mocks.registerCustomFieldTypes(entries);
      actual.registerCustomFieldTypes(entries);
    },
  };
});

function createProps(
  definition: Record<string, unknown>,
  response?: FieldComponentProps['response']
): FieldComponentProps {
  return {
    field: { definition },
    response,
    isPreview: true,
    isEnabled: true,
    onResponse: vi.fn(),
  } as unknown as FieldComponentProps;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('CodeLookup worker', () => {
  class WorkerMock {
    static instances: WorkerMock[] = [];
    onmessage: ((event: MessageEvent) => void) | null = null;
    onerror: ((event: ErrorEvent) => void) | null = null;
    postMessage = vi.fn();
    terminate = vi.fn();

    constructor(readonly url: string | URL, readonly options?: WorkerOptions) {
      WorkerMock.instances.push(this);
    }
  }

  beforeEach(() => {
    WorkerMock.instances = [];
    vi.stubGlobal('Worker', WorkerMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('resolves the emitted worker beneath a host asset base', () => {
    render(
      <CodeLookup
        indexUrl="/ecase/codify"
        workerUrl="/ecase/assets/codify.worker-test.js"
      />
    );

    const worker = WorkerMock.instances[0];
    expect(new URL(worker.url).pathname).toBe(
      '/ecase/assets/codify.worker-test.js'
    );
    expect(worker.options).toEqual({ type: 'module' });
    expect(worker.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'load',
        baseUrl: '/ecase/codify/en',
      })
    );
  });

  it('reports a worker load failure instead of remaining at zero percent', () => {
    render(<CodeLookup indexUrl="/ecase/codify" />);

    act(() => {
      WorkerMock.instances[0].onerror?.(
        new ErrorEvent('error', { message: 'worker: HTTP 404' })
      );
    });

    expect(screen.getByPlaceholderText('Code index unavailable')).toBeTruthy();
  });
});

describe('field-health', () => {
  it('registers the health field types including ChartField', () => {
    registerHealthFieldTypes({ indexUrl: '/codify' });

    expect(mocks.registerCustomFieldTypes).toHaveBeenCalledTimes(3);
    expect(mocks.registerCustomFieldTypes).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ medicationList: expect.any(Object) })
    );
    expect(mocks.registerCustomFieldTypes).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ allergyList: expect.any(Object) })
    );
    expect(mocks.registerCustomFieldTypes).toHaveBeenNthCalledWith(
      3,
      expect.objectContaining({ chartField: expect.any(Object) })
    );

    const medicationField =
      mocks.registerCustomFieldTypes.mock.calls[0][0].medicationList.component;
    render(medicationField(createProps({ question: 'Current medications' })));
    expect(mocks.medicationReconciliation).toHaveBeenCalledWith(
      expect.objectContaining({
        codeLookup: {
          component: CodeLookup,
          indexUrl: '/codify',
          locale: undefined,
        },
      }),
      undefined
    );
  });

  describe('ChartField', () => {
    beforeEach(() => {
      vi.stubGlobal(
        'matchMedia',
        vi.fn(() => ({
          matches: false,
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
        }))
      );
    });

    afterEach(() => vi.unstubAllGlobals());

    const choice = {
      source: 'corporate',
      ref: 'patient-1',
      kind: 'person',
      state: 'visible',
      label: 'Sample Person',
    } as const;

    it('accepts an authored required field and validates the stored selection', () => {
      registerHealthFieldTypes({ indexUrl: '/codify' });
      const definition = formDefinitionSchema.parse({
        id: 'intake',
        title: 'Intake',
        pages: [
          {
            id: 'intake',
            fields: [
              {
                id: 'patient',
                fieldType: 'chartField',
                question: 'Patient',
                required: true,
              },
            ],
          },
        ],
      });
      const normalized = normalizeDefinition(definition.pages);
      expect(validateForm(normalized, {})).toHaveLength(1);
      for (const answer of [
        'not JSON',
        '{}',
        '{"source":"unknown","ref":"p"}',
      ]) {
        expect(validateForm(normalized, { patient: { answer } })).toEqual([
          expect.objectContaining({ fieldId: 'patient', rule: 'required' }),
        ]);
      }
      expect(
        validateForm(normalized, {
          patient: {
            answer: JSON.stringify({ source: choice.source, ref: choice.ref }),
          },
        })
      ).toEqual([]);
    });

    function makeChart() {
      const read = vi.fn(async () => ({ ...choice, canReveal: false }));
      const search = vi.fn(async () => [choice]);
      const capabilities = vi.fn(async () => ({
        sessionPolicy: null,
        supportsNormalReveal: false,
      }));
      const unsupported = async (): Promise<never> => {
        throw new Error('Unsupported');
      };
      const corporate = {
        read,
        search,
        capabilities,
        reveal: unsupported,
        remask: unsupported,
        startSession: unsupported,
        endSession: unsupported,
      };
      return {
        clients: {
          corporate,
          protected: { ...corporate, search: vi.fn(async () => []) },
        },
      } satisfies ChartFieldOptions;
    }

    it('retries only failed ordinary grants after ending a session', async () => {
      const { clients } = makeChart();
      const remask = vi
        .fn(() => clients.corporate.read())
        .mockRejectedValueOnce(new Error('offline'));
      const endSession = vi.fn(async () => undefined);
      const provider = {
        ...clients.protected,
        reveal: clients.corporate.read,
        remask,
        endSession,
      };
      const { result } = renderHook(() =>
        useTemporaryAccess({ ...clients, protected: provider })
      );
      await result.current.reveal('a');
      result.current.sessionRef.current = 'session';
      await result.current.reveal('a', 'session');
      await result.current.reveal('b', 'session');
      await act(() => result.current.close());
      expect(result.current.status).toBe('failed');
      expect(endSession).toHaveBeenCalledWith('session');
      await act(() => result.current.close());
      expect(result.current.status).toBe('ready');
      expect(remask.mock.calls).toEqual([['a'], ['a']]);
      expect(endSession).toHaveBeenCalledTimes(1);
    });

    it('keeps keyboard metrics until the last picker detaches', () => {
      const useNative = () => useKeyboardInset({ source: 'native' });
      const first = renderHook(useNative);
      const second = renderHook(useNative);
      const style = document.documentElement.style;
      act(() => {
        window.dispatchEvent(
          Object.assign(new Event('keyboardWillShow'), { keyboardHeight: 220 })
        );
      });
      first.unmount();
      expect(style.getPropertyValue(KEYBOARD_INSET_VAR)).toBe('220px');
      second.unmount();
      expect(style.getPropertyValue(KEYBOARD_INSET_VAR)).toBe('');
    });

    it('stores only a reference on selection and clears it when the query is edited', async () => {
      const chart = makeChart();
      const onResponse = vi.fn();
      const props = createProps({ question: 'Patient' });
      function Field() {
        const [response, setResponse] = useState(props.response);
        return (
          <ChartField
            {...props}
            chart={chart}
            response={response}
            onResponse={(next) => {
              onResponse(next);
              setResponse(next);
            }}
          />
        );
      }

      render(<Field />);
      const input = screen.getByRole('combobox', { name: 'Patient' });
      fireEvent.change(input, { target: { value: 'sample' } });
      expect(onResponse).not.toHaveBeenCalled();
      fireEvent.click(
        await screen.findByRole('button', { name: /Sample Person/ })
      );
      expect(onResponse).toHaveBeenLastCalledWith({
        answer: JSON.stringify({ source: choice.source, ref: choice.ref }),
      });
      expect((input as HTMLInputElement).value).toBe(choice.label);

      fireEvent.change(input, { target: { value: 'other' } });
      expect(onResponse).toHaveBeenLastCalledWith({ answer: undefined });
      expect(screen.queryByDisplayValue(choice.label)).toBeNull();
    });

    it.each([403, 404, 500])(
      'preserves the saved chart and allows retry after a %i read failure',
      async (status) => {
        const chart = { ...makeChart(), showProtectedAccess: false };
        chart.clients.corporate.read.mockRejectedValueOnce(
          new EntitySearchRequestError(status)
        );
        const props = createProps(
          { id: 'patient', question: 'Patient' },
          { answer: JSON.stringify({ source: choice.source, ref: choice.ref }) }
        );
        render(<ChartField {...props} chart={chart} />);
        expect((await screen.findByRole('alert')).textContent).toContain(
          'selected chart'
        );
        fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
        await screen.findByDisplayValue(choice.label);
        expect(screen.queryByRole('alert')).toBeNull();
        expect(props.onResponse).not.toHaveBeenCalled();
      }
    );

    it('passes a saved reference to the picker but does not mount it in read-only mode', async () => {
      const chart = makeChart();
      const props = createProps(
        { id: 'patient', question: 'Patient' },
        { answer: JSON.stringify({ source: choice.source, ref: choice.ref }) }
      );
      const { rerender } = render(<ChartField {...props} chart={chart} />);
      await waitFor(() =>
        expect(
          (
            screen.getByRole('combobox', {
              name: 'Patient',
            }) as HTMLInputElement
          ).value
        ).toBe(choice.label)
      );
      chart.clients.corporate.read.mockClear();
      expect(screen.getByRole('combobox').id).toMatch(/-answer-patient$/);
      rerender(<ChartField {...props} onResponse={vi.fn()} chart={chart} />);
      expect(chart.clients.corporate.read).not.toHaveBeenCalled();
      rerender(<ChartField {...props} isReadOnly chart={chart} />);
      expect(screen.getByText('Patient: Chart selected.')).toBeTruthy();
      expect(screen.queryByRole('combobox')).toBeNull();
      expect(chart.clients.corporate.read).not.toHaveBeenCalled();
    });

    it('does not restore a previous search when a saved chart is reset', async () => {
      const chart = makeChart();
      const props = createProps({ id: 'patient', question: 'Patient' }, {});
      const { rerender } = render(<ChartField {...props} chart={chart} />);
      fireEvent.change(screen.getByRole('combobox', { name: 'Patient' }), {
        target: { value: 'sample' },
      });
      expect(screen.getByDisplayValue('sample')).toBeTruthy();
      rerender(
        <ChartField
          {...props}
          response={{
            answer: JSON.stringify({ source: choice.source, ref: choice.ref }),
          }}
          chart={chart}
        />
      );
      await screen.findByDisplayValue(choice.label);
      rerender(<ChartField {...props} chart={chart} />);
      expect(screen.getByDisplayValue('')).toBe(
        screen.getByRole('combobox', { name: 'Patient' })
      );
      expect(props.onResponse).not.toHaveBeenCalled();
    });

    it('does not mount the picker in the Builder canvas', () => {
      const chart = makeChart();
      render(
        <ChartField
          {...createProps(
            { question: 'Patient' },
            {
              answer: JSON.stringify({
                source: choice.source,
                ref: choice.ref,
              }),
            }
          )}
          isPreview={false}
          chart={chart}
        />
      );
      expect(screen.getByText('Patient')).toBeTruthy();
      expect(chart.clients.corporate.read).not.toHaveBeenCalled();
      expect(chart.clients.protected.capabilities).not.toHaveBeenCalled();
    });
  });

  it('persists medication changes from the reconciliation component', () => {
    const seededMedications = [
      { id: 'seed', name: 'Seed', status: 'taking' as const },
    ];
    const props = createProps({
      question: 'Current medications',
      medications: seededMedications,
    });
    render(<MedicationListField {...props} codeLookup={codeLookup} />);

    const reconciliationProps = mocks.medicationReconciliation.mock.calls[0][0];
    const medications = [
      { id: 'updated', name: 'Aspirin', status: 'taking' as const },
    ];
    reconciliationProps.onChange?.(medications);

    expect(reconciliationProps.medications).toEqual(seededMedications);
    expect(reconciliationProps.title).toBe('Current medications');
    expect(reconciliationProps.codeLookup).toBe(codeLookup);
    expect(reconciliationProps.readOnly).toBe(false);
    expect(props.onResponse).toHaveBeenCalledWith({
      answer: JSON.stringify({ medications }),
    });
  });

  it('uses allergy responses and clears NKA when an allergy is recorded', () => {
    const props = createProps(
      { allergies: [{ id: 'seed', allergen: 'Seed' }] },
      {
        answer: JSON.stringify({
          allergies: [],
          noKnownAllergies: true,
        }),
      }
    );
    render(<AllergyListField {...props} codeLookup={codeLookup} />);

    const managerProps = mocks.allergyManager.mock.calls[0][0];
    expect(managerProps.allergies).toEqual([]);
    expect(managerProps.noKnownAllergies).toBe(true);
    expect(managerProps.codeLookup).toBe(codeLookup);
    expect(managerProps.inlineAddSearch).toBe(true);

    managerProps.onChange?.([
      { id: 'allergy-1', allergen: 'Penicillin', type: 'drug' },
    ]);

    expect(props.onResponse).toHaveBeenCalledWith({
      answer: JSON.stringify({
        allergies: [{ id: 'allergy-1', allergen: 'Penicillin', type: 'drug' }],
      }),
    });
  });
});
