import React from 'react';
import { Modal, Button } from '../ui';

export default function ConfirmModal({
  isOpen, title, message, confirmText, cancelText, onConfirm, onCancel, isDanger = false,
}) {
  return (
    <Modal
      open={isOpen}
      onClose={onCancel}
      title={title}
      size="sm"
      footer={(
        <>
          <Button variant="secondary" onClick={onCancel}>{cancelText || 'Cancel'}</Button>
          <Button variant={isDanger ? 'dangerSolid' : 'primary'} onClick={onConfirm}>{confirmText || 'Confirm'}</Button>
        </>
      )}
    >
      <p className="text-sm leading-relaxed text-stone-600">{message}</p>
    </Modal>
  );
}
