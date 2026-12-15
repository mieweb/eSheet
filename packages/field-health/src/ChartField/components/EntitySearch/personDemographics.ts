/* Copyright (c) 2026 Medical Informatics Engineering, LLC. */
import type { EntitySearchItem } from './EntitySearch.js';

type PersonProjection = Pick<
  EntitySearchItem,
  'kind' | 'state' | 'age' | 'birthDate'
>;

function civilBirthDate(value?: string): Date | undefined {
  if (!value || !/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(value)) return;
  const date = new Date(`${value}T00:00:00Z`);
  // Date normalizes impossible days such as February 30. Require a round trip.
  if (
    Number.isFinite(date.valueOf()) &&
    date.toISOString().slice(0, 10) === value
  )
    return date;
  return undefined;
}

export function createPersonFormatter(
  locale: string | undefined,
  dateStyle: 'medium' | 'long'
) {
  const ageFormat = new Intl.NumberFormat(locale || undefined);
  const birthFormat = new Intl.DateTimeFormat(locale || undefined, {
    dateStyle,
    calendar: 'gregory',
    timeZone: 'UTC',
  });
  return (item?: PersonProjection): { age?: string; birthDate?: string } => {
    if (item?.kind !== 'person') return {};
    const age = item.age;
    const birth =
      item.state === 'visible' ? civilBirthDate(item.birthDate) : undefined;
    return {
      age:
        age !== undefined && Number.isSafeInteger(age) && age >= 0
          ? ageFormat.format(age)
          : undefined,
      birthDate: birth ? birthFormat.format(birth) : undefined,
    };
  };
}
