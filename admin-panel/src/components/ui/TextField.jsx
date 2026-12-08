import { FieldLabel } from './FieldLabel';

export function TextField({ label, error, required = false, className = '', ...props }) {
  return (
    <label className={`block text-sm font-medium text-slate-700 dark:text-slate-300 ${className}`}>
      <FieldLabel required={required}>{label}</FieldLabel>
      <input
        className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:placeholder:text-slate-500 dark:focus:border-slate-400"
        {...props}
      />
      {error ? <span className="mt-1 block text-xs text-rose-600 dark:text-rose-400">{error}</span> : null}
    </label>
  );
}
