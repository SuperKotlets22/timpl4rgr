import React from 'react';

export default function ConfirmModal({
  open,
  title = 'Подтверждение действия',
  message,
  confirmText = 'Подтвердить',
  danger = true,
  onConfirm,
  onCancel,
}) {
  if (!open) return null;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label={title}>
      <div className="modal-box">
        <h3 style={{ marginTop: 0 }}>{title}</h3>
        <p style={{ color: '#475569', marginBottom: 0 }}>{message}</p>
        <div className="modal-actions">
          <button type="button" className="btn btn-secondary" onClick={onCancel}>
            Отмена
          </button>
          <button
            type="button"
            className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`}
            onClick={onConfirm}
          >
            {confirmText}
          </button>
        </div>
      </div>
    </div>
  );
}
