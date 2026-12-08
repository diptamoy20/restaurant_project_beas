import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

const store = {
  alertQueue: [],
  confirmQueue: [],
  listeners: new Set(),
};

function notify() {
  store.listeners.forEach((l) => l());
}

export function showAlert(message) {
  return new Promise((resolve) => {
    store.alertQueue.push({ message, resolve });
    notify();
  });
}

export function confirmDialog(message) {
  return new Promise((resolve) => {
    store.confirmQueue.push({ message, resolve });
    notify();
  });
}

function CardIcon({ tone }) {
  const isConfirm = tone === 'confirm';
  return (
    <div
      className={`mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl ${
        isConfirm ? 'bg-blue-50 text-blue-600' : 'bg-rose-50 text-rose-500'
      }`}
    >
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-7 w-7">
        {isConfirm ? (
          <>
            <path d="M12 16v-4" />
            <path d="M12 8h.01" />
            <circle cx="12" cy="12" r="10" />
          </>
        ) : (
          <>
            <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
            <path d="M12 9v4" />
            <path d="M12 17h.01" />
          </>
        )}
      </svg>
    </div>
  );
}

function DialogCard({ tone, message, onPrimary, onSecondary, primaryLabel = 'OK', secondaryLabel }) {
  const [closing, setClosing] = useState(false);

  const close = (cb) => {
    setClosing(true);
    setTimeout(() => cb(), 140);
  };

  return (
    <div
      className={`w-[26rem] max-w-[92vw] rounded-[28px] bg-white p-7 text-center shadow-2xl transition-all duration-150 ${
        closing ? 'scale-95 opacity-0' : 'scale-100 opacity-100'
      }`}
    >
      <CardIcon tone={tone} />
      <h3 className="text-lg font-semibold text-slate-950">
        {tone === 'confirm' ? 'Confirm Action' : 'Something went wrong'}
      </h3>
      <p className="mt-2 text-sm leading-relaxed text-slate-500">{message}</p>
      <div className="mt-6 flex justify-center gap-3">
        {tone === 'confirm' && (
          <button
            type="button"
            onClick={() => close(onSecondary)}
            className="min-w-28 rounded-xl bg-slate-100 px-5 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-200"
          >
            {secondaryLabel || 'Cancel'}
          </button>
        )}
        <button
          type="button"
          onClick={() => close(onPrimary)}
          className={`min-w-28 rounded-xl px-5 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-90 ${
            tone === 'confirm' ? 'bg-blue-600' : 'bg-slate-800'
          }`}
        >
          {primaryLabel === 'OK' && tone === 'confirm' ? 'Yes, Continue' : primaryLabel}
        </button>
      </div>
    </div>
  );
}

export function GlobalDialogHost() {
  const [, setTick] = useState(0);

  useEffect(() => {
    const listener = () => setTick((t) => t + 1);
    store.listeners.add(listener);
    return () => store.listeners.delete(listener);
  }, []);

  useEffect(() => {
    window.alert = (msg) => showAlert(msg ? String(msg) : '');
    window.confirm = (msg) => confirmDialog(msg ? String(msg) : '');
    return () => {
      delete window.alert;
      delete window.confirm;
    };
  }, []);

  const alertItem = store.alertQueue[0];
  const confirmItem = store.confirmQueue[0];
  const hasAny = Boolean(alertItem || confirmItem);

  if (!hasAny) return null;

  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-[2px]">
      {alertItem && (
        <DialogCard
          tone="alert"
          message={alertItem.message}
          primaryLabel="OK"
          onPrimary={() => {
            store.alertQueue.shift();
            alertItem.resolve();
            notify();
          }}
        />
      )}
      {confirmItem && (
        <DialogCard
          tone="confirm"
          message={confirmItem.message}
          primaryLabel="Yes, Continue"
          secondaryLabel="Cancel"
          onPrimary={() => {
            store.confirmQueue.shift();
            confirmItem.resolve(true);
            notify();
          }}
          onSecondary={() => {
            store.confirmQueue.shift();
            confirmItem.resolve(false);
            notify();
          }}
        />
      )}
    </div>,
    document.body,
  );
}