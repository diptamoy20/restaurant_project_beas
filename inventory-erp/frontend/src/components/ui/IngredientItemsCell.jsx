import React, { useState } from 'react';
import { Modal } from './Modal';

function InfoIcon({ className = 'h-3.5 w-3.5' }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="10" />
      <path d="M12 16v-4" />
      <path d="M12 8h.01" />
    </svg>
  );
}

function itemName(item) {
  return item.ingredient?.name || item.itemName || `Item #${item.ingredientId ?? item.itemId ?? ''}`;
}

function itemQuantity(item) {
  const qty = Number(item.quantity ?? item.qty ?? 0);
  return Number.isFinite(qty) ? qty : item.quantity;
}

/**
 * Compact ingredient chips for a list of items, with a details icon that opens
 * a modal showing each ingredient's full information.
 */
export function IngredientItemsCell({ items, maxChips = 3, maxWidth = 'max-w-3xl' }) {
  const [open, setOpen] = useState(false);
  const list = Array.isArray(items) ? items : [];

  if (list.length === 0) {
    return <span className="text-slate-400">—</span>;
  }

  const visible = list.slice(0, maxChips);
  const hiddenCount = list.length - visible.length;

  return (
    <>
      <div className="flex items-center gap-2">
        <span className="text-xs text-slate-400 font-medium">{list.length} item{list.length > 1 ? 's' : ''}</span>
        <button
          type="button"
          onClick={() => setOpen(true)}
          title="View item details"
          className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-slate-100 text-slate-600 transition-colors hover:bg-slate-200 hover:text-slate-900"
        >
          <InfoIcon />
        </button>
      </div>

      <div className="mt-1 hidden items-center gap-1 lg:flex">
        {visible.map((item, i) => (
          <span key={i} className="inline-block rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-700">
            {itemName(item)} <span className="font-semibold text-slate-900">x{itemQuantity(item)}</span>
          </span>
        ))}
        {hiddenCount > 0 && (
          <span className="inline-block rounded bg-slate-50 px-2 py-0.5 text-xs font-medium text-slate-500">
            +{hiddenCount} more
          </span>
        )}
      </div>

      <Modal
        open={open}
        title="Item Details"
        maxWidth={maxWidth}
        onClose={() => setOpen(false)}
        footer={
          <button
            type="button"
            className="rounded-xl bg-slate-100 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-200"
            onClick={() => setOpen(false)}
          >
            Close
          </button>
        }
      >
        <div className="overflow-hidden rounded-2xl border border-slate-200">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <th className="px-4 py-2.5 font-semibold">Ingredient</th>
                <th className="px-4 py-2.5 font-semibold">Qty</th>
                <th className="px-4 py-2.5 font-semibold">Unit</th>
                <th className="px-4 py-2.5 font-semibold">SKU</th>
                <th className="px-4 py-2.5 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {list.map((item, i) => {
                const ing = item.ingredient || {};
                return (
                  <tr key={i} className="bg-white">
                    <td className="px-4 py-2.5 font-medium text-slate-900">{itemName(item)}</td>
                    <td className="px-4 py-2.5 text-slate-700">{itemQuantity(item)}</td>
                    <td className="px-4 py-2.5 text-slate-700">{ing.unit || '—'}</td>
                    <td className="px-4 py-2.5 font-mono text-xs text-slate-500">{ing.sku || '—'}</td>
                    <td className="px-4 py-2.5">
                      {ing.status ? (
                        <span className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
                          {ing.status}
                        </span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Modal>
    </>
  );
}