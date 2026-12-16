import { useId, type ReactNode } from 'react';
import type { FieldComponentProps } from '@esheet/core';
import { registerCustomFieldTypes } from '@esheet/fields';
import { ChartFieldView } from './components/EntitySearch/stories/ChartField.js';
import type { ChartDirectoryClients } from './components/EntitySearch/stories/useDirectorySearch.js';

export interface ChartReference {
  source: string;
  ref: string;
}

export interface ChartFieldOptions {
  inlineActions?: ReactNode;
  /** Show protected-directory controls and notices. This does not grant access. */
  showProtectedAccess?: boolean;
  clients: ChartDirectoryClients;
  locale?: string;
  searchGuide?: string;
  searchExamples?: readonly { query: string; detail: string }[];
}

export function parseChartReference(
  answer: unknown
): ChartReference | undefined {
  if (typeof answer !== 'string') return undefined;
  try {
    const value: unknown = JSON.parse(answer);
    if (
      value &&
      typeof value === 'object' &&
      'source' in value &&
      (value.source === 'corporate' || value.source === 'protected') &&
      'ref' in value &&
      typeof value.ref === 'string' &&
      value.ref.trim()
    ) {
      return { source: value.source, ref: value.ref };
    }
  } catch {
    return undefined;
  }
  return undefined;
}

export function ChartField({
  field,
  response,
  isPreview,
  isEnabled,
  isReadOnly,
  isRequired,
  onResponse,
  chart,
}: FieldComponentProps & { chart?: ChartFieldOptions }) {
  const id = `${useId()}-answer-${field.definition.id}`;
  const question =
    'question' in field.definition &&
    typeof field.definition.question === 'string'
      ? field.definition.question
      : 'Chart';
  const reference = parseChartReference(response?.answer);
  if (!isPreview) return <p>{question}</p>;
  if (!chart) return <p role="status">Chart picker is not configured.</p>;
  if (!isEnabled || isReadOnly)
    return (
      <p>
        {question}: {reference ? 'Chart selected.' : 'No chart selected.'}
      </p>
    );

  return (
    <ChartFieldView
      id={id}
      label={question}
      required={isRequired}
      locale={chart.locale ?? 'en'}
      clients={chart.clients}
      inlineActions={chart.inlineActions}
      showProtectedAccess={chart.showProtectedAccess}
      searchGuide={chart.searchGuide}
      searchExamples={chart.searchExamples}
      selection={{
        value: reference,
        onChange: (next) => {
          if (next) {
            const { source, ref } = next;
            onResponse({ answer: JSON.stringify({ source, ref }) });
          } else if (reference) {
            onResponse({ answer: undefined });
          }
        },
      }}
    />
  );
}

export function registerChartFieldType(chart?: ChartFieldOptions): void {
  registerCustomFieldTypes({
    chartField: {
      label: 'ChartField',
      category: 'selection',
      answerType: 'text',
      isAnswerEmpty: (answer) => !parseChartReference(answer),
      hasOptions: false,
      hasMatrix: false,
      defaultProps: { question: 'Chart' },
      component: (props) => <ChartField {...props} chart={chart} />,
    },
  });
}
