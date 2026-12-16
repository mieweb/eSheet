/* Copyright (c) 2026 Medical Informatics Engineering, LLC. */
import * as React from 'react';
import { cn } from '@mieweb/ui';
import { Button } from '@mieweb/ui';
import type { AutocompleteItemAction } from './Autocomplete.js';

interface Props {
  id: string;
  active: boolean;
  actionActive: boolean;
  action?: AutocompleteItemAction;
  onHighlight: (action: boolean) => void;
  onSelect: () => void;
  onAction: () => void;
  children: React.ReactNode;
}

/** Tab stays in the form's natural order. The combobox moves virtual focus between cells. */
export function AutocompleteGridRow({
  id,
  active,
  actionActive,
  action,
  onHighlight,
  onSelect,
  onAction,
  children,
}: Props) {
  function keepInputFocus(event: React.PointerEvent) {
    if (event.button === 0) event.preventDefault();
  }
  return (
    <div
      role="row"
      aria-selected={active}
      data-slot="autocomplete-row"
      className="border-border flex min-w-0 items-center gap-1 border-b last:border-b-0"
    >
      <div
        id={id + '-value'}
        role="gridcell"
        aria-colspan={action ? undefined : 2}
        className="min-w-0 flex-1"
      >
        <button
          type="button"
          tabIndex={-1}
          onClick={onSelect}
          onPointerDown={keepInputFocus}
          onPointerMove={(event) => {
            if (event.pointerType === 'mouse' && (!active || actionActive))
              onHighlight(false);
          }}
          className={cn(
            'hover:bg-muted min-h-11 w-full rounded-md px-2 py-2 text-start text-sm',
            active && !actionActive && 'bg-muted ring-ring ring-2 ring-inset'
          )}
        >
          {children}
        </button>
      </div>
      {action && (
        <div
          id={id + '-action'}
          role="gridcell"
          className="me-1 max-w-[40%] min-w-0 shrink-0 max-sm:mb-1 max-sm:self-end"
        >
          <Button
            type="button"
            tabIndex={-1}
            variant="outline"
            size="sm"
            aria-label={action.ariaLabel}
            disabled={action.disabled}
            onClick={onAction}
            onPointerDown={keepInputFocus}
            onPointerMove={(event) => {
              if (event.pointerType === 'mouse' && !actionActive)
                onHighlight(true);
            }}
            leftIcon={
              action.icon ? (
                <span aria-hidden="true" className="inline-flex shrink-0">
                  {action.icon}
                </span>
              ) : undefined
            }
            className={cn(
              'h-auto min-h-11 max-w-full min-w-11 gap-1 px-2 py-1 text-sm [&_[data-slot=button-label]]:whitespace-normal',
              actionActive && 'ring-ring ring-2 ring-inset'
            )}
          >
            {action.label}
          </Button>
        </div>
      )}
    </div>
  );
}
