/* Copyright (c) 2026 Medical Informatics Engineering, LLC. */
import * as React from 'react';
import { LockKeyhole, ShieldPlus } from 'lucide-react';
import { Button } from '@mieweb/ui';
import {
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalTitle,
} from '@mieweb/ui';
import type { EntitySearchSessionPolicy } from '../entitySearchClient.js';
import { TextAreaPlain } from '@mieweb/ui';
import type { WorkbenchCopy } from './workbenchLabels.js';
import './contactDialogs.css';

export function BreakGlassPrompt({
  policy,
  copy,
  pending,
  error,
  onConfirm,
  onClose,
}: {
  policy: EntitySearchSessionPolicy;
  copy: WorkbenchCopy;
  pending: boolean;
  error: boolean;
  onConfirm: (reason: string) => void;
  onClose: () => void;
}) {
  const titleId = React.useId();
  const policyId = React.useId();
  const [reason, setReason] = React.useState('');
  return (
    <Modal
      open
      size="lg"
      className="entity-dialog"
      aria-labelledby={titleId}
      aria-describedby={policyId}
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
    >
      <ModalHeader className="entity-dialog__header">
        <span className="entity-dialog__symbol entity-dialog__symbol--protected">
          <ShieldPlus aria-hidden="true" />
        </span>
        <ModalTitle className="entity-dialog__title" id={titleId}>
          {copy.start}
        </ModalTitle>
      </ModalHeader>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (reason.trim().length >= 10 && !pending) onConfirm(reason.trim());
        }}
      >
        <ModalBody className="entity-dialog__fields">
          <div className="entity-dialog__policy" id={policyId}>
            <LockKeyhole aria-hidden="true" />
            <div>
              <dl>
                <dt>{copy.scopeHint}</dt>
                <dd>{copy[policy.discoveryScope]}</dd>
              </dl>
              <p>
                {policy.mayRevealIdentity
                  ? copy.revealEnabled
                  : copy.discoverOnly}
              </p>
            </div>
          </div>
          <TextAreaPlain
            label={copy.reason}
            helperText={copy.note}
            required
            minLength={10}
            rows={3}
            autoResize={false}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          {error && <p role="alert">{copy.rejected}</p>}
        </ModalBody>
        <ModalFooter className="entity-dialog__footer">
          <Button
            variant="outline"
            type="button"
            disabled={pending}
            onClick={onClose}
          >
            {copy.cancel}
          </Button>
          <Button
            type="submit"
            disabled={reason.trim().length < 10}
            isLoading={pending}
          >
            {copy.confirm}
          </Button>
        </ModalFooter>
      </form>
    </Modal>
  );
}
