/* Copyright (c) 2026 Medical Informatics Engineering, LLC. */
import { useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BookOpen, ExternalLink } from 'lucide-react';
import { Button } from '@mieweb/ui';
import {
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalTitle,
} from '@mieweb/ui';
import { searchGuideCopy, type GuideContext } from './searchGuideCopy.js';
import './contactDialogs.css';

export function SearchGuide({
  context,
  locale,
  mayRevealIdentity,
  templateUrl,
  hint,
  searches,
}: {
  context: GuideContext;
  locale: string;
  mayRevealIdentity?: boolean;
  templateUrl?: string;
  hint?: string;
  searches?: readonly { query: string; detail: string }[];
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  const copy = searchGuideCopy(context, locale, mayRevealIdentity);

  function close() {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  }

  return (
    <div className="entity-search-guide flex flex-wrap items-center gap-x-2 text-sm">
      <span
        id={id + '-hint'}
        className="entity-search-guide__hint text-muted-foreground"
      >
        {hint ?? copy.hint}
      </span>
      <Button
        ref={trigger}
        className="entity-search-guide__trigger min-h-11 px-1"
        size="sm"
        variant="link"
        leftIcon={<BookOpen aria-hidden="true" size={16} />}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-describedby={id + '-hint'}
        onClick={() => setOpen(true)}
      >
        {copy.trigger}
      </Button>
      {open &&
        createPortal(
          <div
            className="entity-search-guide__dialog chart-field__dialog"
            lang={locale}
            dir={locale.startsWith('ar') ? 'rtl' : 'ltr'}
          >
            <Modal
              open
              size="lg"
              id={id}
              aria-describedby={id + '-intro'}
              onOpenChange={(next) => {
                if (!next) close();
              }}
              className="entity-dialog"
            >
              <ModalHeader className="entity-dialog__header">
                <ModalTitle className="entity-dialog__title">
                  {copy.title}
                </ModalTitle>
              </ModalHeader>
              <ModalBody
                className="entity-search-guide__body focus-visible:ring-ring space-y-4 text-sm leading-relaxed focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset"
                tabIndex={0}
                role="region"
                aria-labelledby={id + '-examples'}
              >
                <p id={id + '-intro'}>{copy.introduction}</p>
                <h3 id={id + '-examples'} className="text-base font-semibold">
                  {copy.examples}
                </h3>
                <dl className="divide-border divide-y">
                  {(searches ?? copy.searches).map(({ query, detail }) => (
                    <div
                      key={query}
                      className="entity-search-guide__example grid gap-1 py-2 first:pt-0"
                    >
                      <dt>
                        <bdi dir="ltr" className="font-mono font-semibold">
                          {query}
                        </bdi>
                      </dt>
                      <dd>{detail}</dd>
                    </div>
                  ))}
                </dl>
                {copy.guidance && <p>{copy.guidance}</p>}
                {copy.addTip && <p>{copy.addTip}</p>}
                {copy.identifierTip && <p>{copy.identifierTip}</p>}
                {copy.formEnd && <p>{copy.formEnd}</p>}
                {templateUrl && <p>{copy.templateHelp}</p>}
                <div className="flex flex-col items-start">
                  {[
                    ...(templateUrl
                      ? [{ url: templateUrl, label: copy.templateLink }]
                      : []),
                  ].map(({ url, label }) => (
                    <a
                      key={url}
                      className="text-primary-800 focus-visible:ring-ring dark:text-primary-400 inline-flex min-h-11 items-center gap-2 rounded-sm font-medium underline underline-offset-4 focus-visible:ring-2"
                      href={url}
                      target="_blank"
                      rel="noreferrer"
                      aria-describedby={id + '-new-tab'}
                    >
                      {label}
                      <ExternalLink aria-hidden="true" size={15} />
                    </a>
                  ))}
                </div>
                <span id={id + '-new-tab'} className="sr-only">
                  {copy.newTab}
                </span>
              </ModalBody>
              <ModalFooter className="entity-dialog__footer">
                <Button type="button" variant="outline" onClick={close}>
                  {copy.close}
                </Button>
              </ModalFooter>
            </Modal>
          </div>,
          document.body
        )}
    </div>
  );
}
