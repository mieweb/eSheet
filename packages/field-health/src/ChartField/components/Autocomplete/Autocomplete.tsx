/* Copyright (c) 2026 Medical Informatics Engineering, LLC. */
import * as React from 'react';
import { createPortal } from 'react-dom';
import { AutocompleteGridRow } from './AutocompleteGridRow.js';
import { type VariantProps } from 'class-variance-authority';
import { cn } from '@mieweb/ui';
import { useClickOutside } from '../../hooks/useClickOutside.js';
import { useAnchoredPosition } from '../../hooks/useAnchoredPosition.js';
import {
  inputVariants,
  floatingLabelVariants,
  RequiredMark,
  type RequiredMarkVariant,
} from '@mieweb/ui';

/** An independent command for one suggestion. Its label is visible and translatable. */
export interface AutocompleteItemAction {
  label: string;
  ariaLabel?: string;
  icon?: React.ReactNode;
  disabled?: boolean;
  onClick: () => void;
}

export interface AutocompleteProps<T>
  extends Pick<VariantProps<typeof inputVariants>, 'size'> {
  /** Candidate items to search through. */
  items: T[];
  /** Called when the user picks an item. */
  onSelect: (item: T) => void;
  /** Returns a stable key for an item (used for React keys & option ids). */
  getItemKey: (item: T) => string;
  /** Renders the visible content of a result row. */
  renderItem: (item: T) => React.ReactNode;
  /** Render an interactive grid popup. Return undefined for suggestions with no secondary action. */
  getItemAction?: (item: T) => AutocompleteItemAction | undefined;
  /**
   * Predicate used to filter `items` by the current query. When omitted, all
   * `items` are shown as-is (the caller is responsible for filtering).
   */
  filter?: (item: T, query: string) => boolean;
  /** Controlled query value. */
  value?: string;
  /** Default query value (uncontrolled). */
  defaultValue?: string;
  /** Called whenever the query changes. */
  onValueChange?: (query: string) => void;
  /** Placeholder text for the search input. */
  placeholder?: string;
  /** Content shown when there are no matching items. */
  emptyMessage?: React.ReactNode;
  /**
   * Renders the label of a "create new" action appended to the results. When
   * provided together with `onCreate`, the action row is shown.
   */
  createLabel?: (query: string) => React.ReactNode;
  /** Called when the "create new" action is chosen. Receives the query. */
  onCreate?: (query: string) => void;
  /** Minimum query length before results open. Defaults to 1. */
  minQueryLength?: number;
  /** Clear the query after a selection. Defaults to true. */
  clearOnSelect?: boolean;
  /** Close an open popup on Enter even when no option is highlighted. */
  dismissOnEnter?: boolean;
  /** Anchor suggestions to a larger enclosing field with integrated controls. */
  popupAnchorRef?: React.RefObject<HTMLDivElement | null>;
  /** Keep suggestions within the visible portion of a host with fixed controls. */
  popupBoundaryRef?: React.RefObject<HTMLElement | null>;
  /** Accessible name for the results listbox. */
  listLabel?: string;
  /** Language and direction for the input wrapper and its portaled popup. */
  lang?: string;
  dir?: React.HTMLAttributes<HTMLDivElement>['dir'];
  /** Disable the input. */
  disabled?: boolean;
  /** Label for the input. */
  label?: string;
  /**
   * How the label is rendered.
   * - `stacked` (default): label above the input.
   * - `floating`: label rests inside the input like a placeholder and floats
   *   to the top of the field when focused or filled. Ignores `placeholder`.
   */
  labelVariant?: 'stacked' | 'floating';
  /** Whether the input is required. */
  required?: boolean;
  /**
   * Color of the required asterisk.
   * - `default`: destructive (hard requirement).
   * - `warning`: warning color (soft requirement / recommended).
   */
  requiredVariant?: RequiredMarkVariant;
  /** Accessible label for the combobox input. */
  'aria-label'?: string;
  /** Class applied to the outer wrapper. */
  className?: string;
  /** Class applied to the input element. */
  inputClassName?: string;
  /** Forwarded ref to the underlying input. */
  inputRef?: React.Ref<HTMLInputElement>;
  /** Additional props forwarded to the input element. */
  inputProps?: Omit<
    React.InputHTMLAttributes<HTMLInputElement>,
    | 'value'
    | 'defaultValue'
    | 'onChange'
    | 'size'
    | 'placeholder'
    | 'disabled'
    | 'required'
    | 'aria-label'
  >;
}

type Row<T> =
  | { kind: 'item'; item: T; key: string; action?: AutocompleteItemAction }
  | { kind: 'create'; key: string; action?: undefined };

/**
 * A data-agnostic, presentational combobox. It renders a search input with a
 * filterable results popover and an optional "create new" action. All data and
 * side effects are supplied via props/callbacks so it can be wired to any store.
 *
 * @example
 * ```tsx
 * <Autocomplete
 *   items={employees}
 *   getItemKey={(e) => e.id}
 *   filter={(e, q) => e.name.toLowerCase().includes(q.toLowerCase())}
 *   renderItem={(e) => <span>{e.name}</span>}
 *   onSelect={handleSelect}
 *   placeholder="Search employees…"
 * />
 * ```
 */
function Autocomplete<T>({
  items,
  onSelect,
  getItemKey,
  renderItem,
  getItemAction,
  filter,
  value: controlledValue,
  defaultValue = '',
  onValueChange,
  placeholder,
  emptyMessage,
  createLabel,
  onCreate,
  minQueryLength = 1,
  clearOnSelect = true,
  dismissOnEnter = false,
  listLabel,
  popupAnchorRef,
  popupBoundaryRef,
  lang,
  dir,
  disabled,
  label,
  labelVariant = 'stacked',
  required = false,
  requiredVariant,
  size,
  className,
  inputClassName,
  inputRef,
  inputProps,
  'aria-label': ariaLabel,
}: AutocompleteProps<T>) {
  const [uncontrolledValue, setUncontrolledValue] =
    React.useState(defaultValue);
  const isControlled = controlledValue !== undefined;
  const query = isControlled ? controlledValue : uncontrolledValue;

  const [open, setOpen] = React.useState(false);
  const [active, setActive] = React.useState<{
    key: string;
    action: boolean;
  } | null>(null);
  const grid = !!getItemAction;

  const containerRef = React.useRef<HTMLDivElement>(null);
  const listId = React.useId();
  const generatedInputId = React.useId();
  const { onKeyDown, onFocus, onBlur, ...nativeProps } = inputProps ?? {};
  const inputId = nativeProps.id ?? generatedInputId;

  const isFloating = labelVariant === 'floating' && !!label;
  const requiredMark = required && <RequiredMark variant={requiredVariant} />;

  const meetsMinLength = query.length >= minQueryLength;

  const filteredItems = React.useMemo(() => {
    if (!filter) return items;
    return items.filter((item) => filter(item, query));
  }, [items, filter, query]);

  const showCreate = Boolean(onCreate && createLabel && query.length > 0);

  const rows = React.useMemo<Row<T>[]>(() => {
    const itemRows: Row<T>[] = filteredItems.map((item) => ({
      kind: 'item',
      item,
      key: `item-${getItemKey(item)}`,
      action: getItemAction?.(item),
    }));
    if (showCreate) {
      itemRows.push({ kind: 'create', key: '__create__' });
    }
    return itemRows;
  }, [filteredItems, showCreate, getItemKey, getItemAction]);

  const activeIndex = rows.findIndex(
    (row) => row.key === active?.key && (!active.action || row.action)
  );
  const activeRow = rows[activeIndex];
  const hasContent =
    rows.length > 0 || (meetsMinLength && emptyMessage != null);
  const isOpen = !disabled && open && meetsMinLength && hasContent;
  const listOpen = isOpen && rows.length > 0;

  // Portal + fixed positioning so the listbox escapes overflow-hidden
  // ancestors (cards, dialogs, scroll containers, …).
  const { anchorRef, floatingRef, style } = useAnchoredPosition<
    HTMLDivElement,
    HTMLDivElement
  >({
    open: isOpen,
    anchorRef: popupAnchorRef,
    matchWidth: true,
    maxHeight: 300,
    useVisualViewport: true,
    boundaryRef: popupBoundaryRef,
  });

  const outsideRefs = React.useMemo(
    () => [containerRef, floatingRef],
    [floatingRef]
  );
  useClickOutside(outsideRefs, () => setOpen(false), open);

  const setQuery = React.useCallback(
    (next: string) => {
      if (!isControlled) setUncontrolledValue(next);
      onValueChange?.(next);
    },
    [isControlled, onValueChange]
  );

  React.useEffect(() => {
    if (!isOpen || activeIndex < 0) setActive(null);
  }, [isOpen, activeIndex]);

  const commitRow = (row: Row<T>) => {
    if (row.kind === 'item') {
      onSelect(row.item);
    } else {
      onCreate?.(query);
    }
    setOpen(false);
    setActive(null);
    if (clearOnSelect) setQuery('');
  };

  const invokeAction = (row: Row<T>) => {
    if (!row.action || row.action.disabled) return;
    setActive({ key: row.key, action: true });
    containerRef.current
      ?.querySelector<HTMLInputElement>('[role="combobox"]')
      ?.focus({ preventScroll: true });
    row.action.onClick();
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setQuery(e.target.value);
    setOpen(true);
    setActive(null);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    onKeyDown?.(e);
    if (e.defaultPrevented || e.nativeEvent.isComposing) return;
    if (grid && (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey)) {
      setActive(null);
      return;
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!meetsMinLength || !hasContent) return;
      e.preventDefault();
      setOpen(true);
      if (!rows.length) return;
      const next =
        e.key === 'ArrowDown'
          ? (activeIndex + 1) % rows.length
          : activeIndex <= 0
          ? rows.length - 1
          : activeIndex - 1;
      setActive({
        key: rows[next].key,
        action: !!(active?.action && rows[next].action),
      });
    } else if (
      grid &&
      isOpen &&
      activeRow &&
      (e.key === 'ArrowRight' || e.key === 'ArrowLeft')
    ) {
      e.preventDefault();
      const rtl =
        dir === 'rtl' ||
        (dir !== 'ltr' &&
          window.getComputedStyle(containerRef.current ?? e.currentTarget)
            .direction === 'rtl');
      const forward = e.key === (rtl ? 'ArrowLeft' : 'ArrowRight');
      if (
        (forward && !active?.action && activeRow.action) ||
        (!forward && active?.action)
      ) {
        setActive({ key: activeRow.key, action: forward });
      } else {
        const next =
          rows[(activeIndex + (forward ? 1 : rows.length - 1)) % rows.length];
        setActive({ key: next.key, action: !forward && !!next.action });
      }
    } else if (grid && (e.key === 'Home' || e.key === 'End')) {
      setActive(null);
    } else if (grid && isOpen && active?.action && activeRow && e.key === ' ') {
      e.preventDefault();
      invokeAction(activeRow);
    } else if (e.key === 'Enter' && isOpen) {
      if (activeIndex >= 0) {
        e.preventDefault();
        if (active?.action) invokeAction(activeRow);
        else commitRow(activeRow);
      } else if (dismissOnEnter) {
        e.preventDefault();
        setOpen(false);
      }
    } else if (e.key === 'Escape' && isOpen) {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
    } else if (e.key === 'Tab') {
      setOpen(false);
    }
  };

  const optionId = (key: string) =>
    `${listId}-opt-${grid ? encodeURIComponent(key) : key}`;
  const activeId =
    isOpen && activeRow
      ? optionId(activeRow.key) +
        (grid ? (active?.action ? '-action' : '-value') : '')
      : undefined;

  React.useEffect(() => {
    if (activeId) {
      document.getElementById(activeId)?.scrollIntoView?.({ block: 'nearest' });
    }
  }, [activeId, activeRow?.action?.label]);

  return (
    <div
      ref={(node) => {
        containerRef.current = node;
        if (!popupAnchorRef) anchorRef.current = node;
      }}
      lang={lang}
      dir={dir}
      data-slot="autocomplete"
      className={cn('relative', className)}
    >
      {label && !isFloating && (
        <label
          data-slot="autocomplete-label"
          htmlFor={inputId}
          className="text-foreground mb-1.5 block text-sm font-medium"
        >
          {label}
          {requiredMark}
        </label>
      )}
      <input
        ref={inputRef}
        id={inputId}
        type="text"
        role="combobox"
        aria-expanded={listOpen}
        aria-controls={listOpen ? listId : undefined}
        aria-autocomplete="list"
        aria-haspopup={grid ? 'grid' : undefined}
        aria-activedescendant={activeId}
        aria-label={ariaLabel}
        autoComplete="off"
        // The shared Input slot: condensed-view.css keys density off it.
        data-slot="input"
        value={query}
        // A single-space placeholder keeps :placeholder-shown reliable so the
        // label can float via CSS alone (mirrors Input).
        placeholder={isFloating ? ' ' : placeholder}
        disabled={disabled}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        onBlur={(event) => {
          if (!grid || !floatingRef.current?.contains(event.relatedTarget))
            setOpen(false);
          onBlur?.(event);
        }}
        onFocus={(event) => {
          onFocus?.(event);
          if (meetsMinLength) setOpen(true);
        }}
        className={cn(
          inputVariants({
            size,
            labelVariant: isFloating ? 'floating' : 'stacked',
          }),
          inputClassName
        )}
        {...nativeProps}
        required={required}
      />
      {isFloating && (
        <label
          data-slot="autocomplete-label"
          htmlFor={inputId}
          className={floatingLabelVariants({ size })}
        >
          {label}
          {requiredMark}
        </label>
      )}

      {isOpen &&
        createPortal(
          <div
            ref={floatingRef}
            style={style}
            id={listId}
            role={listOpen ? (grid ? 'grid' : 'listbox') : undefined}
            aria-colcount={listOpen && grid ? 2 : undefined}
            aria-label={listOpen ? listLabel ?? ariaLabel ?? label : undefined}
            dir={dir}
            lang={lang}
            data-slot="autocomplete-list"
            className={cn(
              'border-border overflow-auto rounded-md border',
              'bg-card text-card-foreground shadow-lg'
            )}
          >
            {rows.length === 0
              ? emptyMessage != null && (
                  <div
                    data-slot="autocomplete-empty"
                    className="text-muted-foreground px-4 py-3 text-sm"
                  >
                    {emptyMessage}
                  </div>
                )
              : rows.map((row, index) => {
                  const isActive = index === activeIndex;
                  const id = optionId(row.key);
                  const content =
                    row.kind === 'create'
                      ? createLabel!(query)
                      : renderItem(row.item);
                  if (grid) {
                    return (
                      <AutocompleteGridRow
                        key={row.key}
                        id={id}
                        active={isActive}
                        actionActive={isActive && !!active?.action}
                        action={row.action}
                        onHighlight={(action) =>
                          setActive({ key: row.key, action })
                        }
                        onSelect={() => commitRow(row)}
                        onAction={() => invokeAction(row)}
                      >
                        {content}
                      </AutocompleteGridRow>
                    );
                  }
                  return (
                    <button
                      key={row.key}
                      id={id}
                      type="button"
                      role="option"
                      tabIndex={-1}
                      aria-selected={isActive}
                      data-slot={
                        row.kind === 'create'
                          ? 'autocomplete-create'
                          : 'autocomplete-option'
                      }
                      onMouseEnter={() =>
                        setActive({ key: row.key, action: false })
                      }
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => commitRow(row)}
                      className={cn(
                        'w-full px-4 py-3 text-start text-sm transition-colors',
                        'border-border border-b last:border-b-0',
                        'focus:outline-none',
                        isActive
                          ? 'bg-muted text-foreground'
                          : 'hover:bg-muted',
                        row.kind === 'create' &&
                          'text-primary-800 flex items-center gap-2 font-medium'
                      )}
                    >
                      {content}
                    </button>
                  );
                })}
          </div>,
          document.body
        )}
    </div>
  );
}

Autocomplete.displayName = 'Autocomplete';

export { Autocomplete };
