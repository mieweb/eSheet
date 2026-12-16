/* Copyright (c) 2026 Medical Informatics Engineering, LLC. */
import * as React from 'react';
import { ChevronDown, Ellipsis, ListFilter, Search } from 'lucide-react';
import { useAnchoredPosition } from '../../hooks/useAnchoredPosition.js';
import { useClickOutside } from '../../hooks/useClickOutside.js';
import { useEscapeKey } from '../../hooks/useEscapeKey.js';
import { cn } from '@mieweb/ui';
import { Button } from '@mieweb/ui';
import { inputVariants } from '@mieweb/ui';
import type { EntitySearchLabels, EntitySearchProps } from './EntitySearch.js';

const compactWidth = '(max-width: 639px)';
const wideWidth = '(min-width: 1024px)';

function subscribeToWidth(notify: () => void) {
  const widths = [compactWidth, wideWidth].map((query) =>
    window.matchMedia(query)
  );
  for (const width of widths) width.addEventListener('change', notify);
  return () => {
    for (const width of widths) width.removeEventListener('change', notify);
  };
}

function getWidth() {
  if (window.matchMedia(compactWidth).matches) return 'compact';
  return window.matchMedia(wideWidth).matches ? 'wide' : 'standard';
}

const serverWidth = () => 'standard' as const;

function hasActions(children: React.ReactNode): boolean {
  return React.Children.toArray(children).some((child) =>
    React.isValidElement<{ children?: React.ReactNode }>(child) &&
    child.type === React.Fragment
      ? hasActions(child.props.children)
      : true
  );
}

type Props = Pick<
  EntitySearchProps,
  'onSourceChange' | 'actions' | 'inlineActions' | 'dir' | 'popupBoundaryRef'
> & {
  sources: NonNullable<EntitySearchProps['sources']>;
  source: string;
  labels: EntitySearchLabels;
  picker: boolean;
  pill: boolean;
  barRef: React.RefObject<HTMLDivElement | null>;
  className?: string;
  children: (inputClassName: string) => React.ReactNode;
};

export function EntitySearchToolbar({
  sources,
  source,
  onSourceChange,
  actions,
  inlineActions,
  labels,
  picker,
  pill,
  barRef,
  dir,
  popupBoundaryRef,
  className,
  children,
}: Props) {
  // Hydrate the same standard toolbar rendered on the server before selecting a layout.
  const width = React.useSyncExternalStore(
    subscribeToWidth,
    getWidth,
    serverWidth
  );
  const compact = width === 'compact';
  const disclosure = compact || pill;
  const hasSource =
    Boolean(onSourceChange) && sources.length > (compact || picker ? 1 : 0);
  const useRadios =
    hasSource &&
    !picker &&
    width === 'wide' &&
    sources.length >= 2 &&
    sources.length <= 6;
  const hasOptions = hasSource || hasActions(actions);
  const unifiedField = pill || (compact && (!picker || hasOptions));
  const [open, setOpen] = React.useState(false);
  const expanded = disclosure && hasOptions && open;
  const panelId = React.useId();
  const sourceId = React.useId();
  const trigger = React.useRef<HTMLButtonElement>(null);
  const { floatingRef: options, style: optionStyle } = useAnchoredPosition<
    HTMLDivElement,
    HTMLDivElement
  >({
    open: pill && expanded,
    anchorRef: barRef,
    placement: dir === 'rtl' ? 'bottom-start' : 'bottom-end',
    useVisualViewport: true,
    boundaryRef: popupBoundaryRef,
    maxHeight: 320,
  });
  const optionsFocused = React.useRef(false);
  const previousWidth = React.useRef(width);
  const more = labels.moreOptions ?? 'More options';

  function closeOptions() {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  }
  useEscapeKey(closeOptions, expanded, options);
  const dismissRefs = React.useMemo(() => [trigger, options], [options]);
  useClickOutside(dismissRefs, () => setOpen(false), expanded);
  React.useEffect(() => {
    if (!hasOptions || !disclosure) setOpen(false);
    if (!pill && previousWidth.current !== width && optionsFocused.current) {
      const focus = compact
        ? trigger.current
        : options.current?.querySelector<HTMLElement>(
            'input:checked, select, button'
          );
      focus?.focus({ preventScroll: true });
    }
    previousWidth.current = width;
  }, [width, compact, hasOptions, disclosure, options, pill]);

  const sourceSelect = hasSource && !useRadios && (
    <div
      data-slot="entity-search-source"
      className="relative min-w-0 flex-[1_1_8rem]"
    >
      <label
        htmlFor={sourceId}
        className={
          disclosure
            ? 'text-muted-foreground mb-1 block text-xs font-semibold'
            : 'sr-only'
        }
      >
        {labels.source}
      </label>
      <div className="relative">
        <ListFilter
          aria-hidden
          className="text-muted-foreground pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2"
        />
        <select
          id={sourceId}
          value={source}
          onChange={(event) => {
            if (expanded) closeOptions();
            onSourceChange?.(event.currentTarget.value);
          }}
          className={cn(inputVariants(), 'min-h-11 appearance-none ps-10 pe-9')}
        >
          {sources.map((entry) => (
            <option key={entry.id} value={entry.id}>
              {entry.label}
            </option>
          ))}
        </select>
        <ChevronDown
          aria-hidden
          className="text-muted-foreground pointer-events-none absolute end-3 top-1/2 size-4 -translate-y-1/2"
        />
      </div>
    </div>
  );
  return (
    <div
      data-slot="entity-search-controls"
      onFocusCapture={(event) => {
        optionsFocused.current =
          Boolean(trigger.current?.contains(event.target)) ||
          Boolean(options.current?.contains(event.target));
        if (pill && expanded && !optionsFocused.current) setOpen(false);
      }}
      onBlurCapture={(event) => {
        if (
          event.relatedTarget &&
          !event.currentTarget.contains(event.relatedTarget)
        ) {
          optionsFocused.current = false;
          if (expanded) setOpen(false);
        }
      }}
      className={cn(
        'bg-background flex flex-wrap items-end gap-2',
        unifiedField && 'flex-col-reverse items-stretch',
        pill && 'bg-transparent',
        compact &&
          !picker &&
          'border-border sticky z-10 order-last mt-auto border-t py-2',
        className
      )}
      style={
        compact && !picker
          ? {
              bottom:
                'var(--entity-search-dock-bottom, var(--mieweb-keyboard-inset, 0px))',
              paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom))',
            }
          : undefined
      }
    >
      <div
        ref={barRef}
        data-slot="entity-search-bar"
        style={
          pill
            ? {
                backgroundColor:
                  'color-mix(in srgb, var(--mieweb-primary-500) 6%, var(--mieweb-card))',
              }
            : undefined
        }
        className={cn(
          unifiedField
            ? 'border-input bg-background focus-within:border-ring flex w-full min-w-0 items-center rounded-full border px-1 shadow-sm'
            : 'contents',
          pill && 'focus-within:ring-ring focus-within:ring-2'
        )}
      >
        <div
          data-slot="entity-search-query"
          className={
            unifiedField
              ? 'flex min-w-0 flex-1 items-center'
              : 'relative min-w-0 flex-[2_1_12rem]'
          }
        >
          <Search
            aria-hidden
            className={cn(
              'text-muted-foreground pointer-events-none size-4 shrink-0',
              unifiedField
                ? 'ms-3'
                : 'absolute start-3 top-1/2 z-10 -translate-y-1/2'
            )}
          />
          <div className="min-w-0 flex-1">
            {children(
              pill
                ? 'min-h-11 rounded-none border-0 bg-transparent px-2 focus:ring-0'
                : unifiedField
                ? 'min-h-11 ps-10 max-sm:rounded-none max-sm:border-0 max-sm:bg-transparent max-sm:px-2 max-sm:focus:ring-0'
                : 'min-h-11 ps-10'
            )}
          </div>
        </div>
        {inlineActions}
        {disclosure && hasOptions && (
          <Button
            type="button"
            ref={trigger}
            variant="ghost"
            size="icon"
            data-action="more"
            aria-label={more}
            title={more}
            aria-expanded={expanded}
            aria-controls={panelId}
            className={cn(
              'text-foreground size-11 min-h-11 min-w-11 shrink-0 rounded-full',
              expanded && 'bg-muted'
            )}
            onClick={(event) => {
              event.currentTarget.focus({ preventScroll: true });
              setOpen(!expanded);
            }}
          >
            <Ellipsis aria-hidden size={20} />
          </Button>
        )}
      </div>
      <div
        ref={options}
        id={panelId}
        role={disclosure && hasOptions ? 'group' : undefined}
        aria-label={disclosure && hasOptions ? more : undefined}
        hidden={disclosure && !expanded}
        style={pill && expanded ? optionStyle : undefined}
        data-slot="entity-search-options"
        className={
          pill && expanded
            ? 'bg-card text-card-foreground border-border flex w-72 flex-col items-stretch gap-1 overflow-y-auto rounded-xl border p-2 shadow-lg [&_button]:min-h-11 [&_select]:min-h-11'
            : disclosure
            ? expanded
              ? 'border-border bg-background flex max-h-[45dvh] flex-wrap items-end gap-2 overflow-y-auto rounded-xl border p-2 shadow-md [&_button]:min-h-11 [&_select]:min-h-11'
              : 'hidden'
            : 'contents'
        }
        onClickCapture={(event) => {
          const target = event.target;
          if (
            !expanded ||
            !(target instanceof Element) ||
            !event.currentTarget.contains(target)
          )
            return;
          // A host command may immediately open a dialog. Its return target must survive closing this disclosure.
          const command = target.closest('button, [role="button"], a[href]');
          const popup = command?.getAttribute('aria-haspopup');
          if (command && (!popup || (pill && popup === 'dialog')))
            closeOptions();
        }}
      >
        {!pill && sourceSelect}
        {actions}
        {pill && sourceSelect}
        {useRadios && (
          <div
            role="radiogroup"
            aria-label={labels.source}
            data-slot="entity-search-sources"
            className="flex w-full min-w-0 basis-full flex-wrap gap-1"
          >
            {sources.map((entry) => (
              <label key={entry.id} className="relative max-w-full min-w-0">
                <input
                  type="radio"
                  name={sourceId}
                  value={entry.id}
                  checked={source === entry.id}
                  onChange={() => onSourceChange?.(entry.id)}
                  className="peer absolute inset-0 h-full w-full cursor-pointer opacity-0"
                />
                <span className="border-border text-muted-foreground peer-checked:border-primary-800 peer-checked:bg-primary-800 peer-focus-visible:ring-ring inline-flex min-h-11 max-w-full items-center rounded-full border px-4 py-1 text-sm font-semibold break-words peer-checked:text-white peer-focus-visible:ring-2 peer-focus-visible:ring-offset-2">
                  {entry.label}
                </span>
              </label>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
