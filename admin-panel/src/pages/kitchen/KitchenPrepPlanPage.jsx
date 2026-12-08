import React, { useEffect, useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import {
  useGetPrepPlansQuery,
  useCreatePrepPlanMutation,
  useUpdatePrepPlanMutation,
  useUpdatePrepPlanStatusMutation,
  useDeletePrepPlanMutation,
  useCheckPrepPlanAvailabilityMutation,
  useGetPrepPlanInventorySettingQuery,
  useUpdatePrepPlanInventorySettingMutation,
  useRunPrepPlanAutoRequestCheckMutation,
} from '../../services/kitchenApi';
import { useGetAdminRestaurantMenuQuery } from '../../services/menuApi';
import { KitchenSubNav } from './KitchenSubNav';

const STATUS_STYLES = {
  DRAFT: 'bg-slate-500/10 text-slate-600 dark:text-slate-300',
  ACTIVE: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
  COMPLETED: 'bg-sky-500/10 text-sky-600 dark:text-sky-400',
  CANCELLED: 'bg-rose-500/10 text-rose-600 dark:text-rose-400',
};

const STATUS_LABELS = {
  DRAFT: 'Draft',
  ACTIVE: 'Active',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
};

const EMPTY_FORM = {
  name: '',
  notes: '',
  startDate: '',
  endDate: '',
  repeatDaily: true,
  totalDays: 1,
  selected: [], // [{ menuItemId, plannedQuantity }]
};

export function KitchenPrepPlanPage() {
  const { restaurantId } = useSelector((state) => state.kitchen);
  const [mode, setMode] = useState('list'); // list | editor
  const [editingPlan, setEditingPlan] = useState(null);
  const [search, setSearch] = useState('');
  const [form, setForm] = useState(EMPTY_FORM);
  const [availability, setAvailability] = useState(null);
  const [checking, setChecking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const { data: plans = [], isLoading, error: plansError } = useGetPrepPlansQuery(restaurantId, {
    skip: !restaurantId,
  });
  const { data: menuData } = useGetAdminRestaurantMenuQuery(restaurantId, { skip: !restaurantId });

  const [createPlan] = useCreatePrepPlanMutation();
  const [updatePlan] = useUpdatePrepPlanMutation();
  const [updateStatus] = useUpdatePrepPlanStatusMutation();
  const [deletePlan] = useDeletePrepPlanMutation();
  const [checkAvailability] = useCheckPrepPlanAvailabilityMutation();
  const {
    data: inventorySetting,
    isLoading: settingLoading,
    isFetching: settingFetching,
  } = useGetPrepPlanInventorySettingQuery(restaurantId, { skip: !restaurantId });
  const [updateSetting] = useUpdatePrepPlanInventorySettingMutation();
  const [runAutoCheck] = useRunPrepPlanAutoRequestCheckMutation();

  const [settingForm, setSettingForm] = useState({ enabled: false, checkTime: '08:00' });
  const [settingSaving, setSettingSaving] = useState(false);
  const [settingRunning, setSettingRunning] = useState(false);
  const [settingMessage, setSettingMessage] = useState('');
  const [runResult, setRunResult] = useState(null);

  useEffect(() => {
    if (inventorySetting) {
      setSettingForm({
        enabled: inventorySetting.enabled ?? false,
        checkTime: inventorySetting.checkTime || '08:00',
      });
    }
  }, [inventorySetting]);

  const handleSaveSetting = async () => {
    setSettingSaving(true);
    setSettingMessage('');
    try {
      await updateSetting({ restaurantId, body: settingForm }).unwrap();
      setSettingMessage('Auto requisition setting saved.');
    } catch (err) {
      setSettingMessage('Failed to save the auto requisition setting.');
    } finally {
      setSettingSaving(false);
    }
  };

  const handleRunAutoCheck = async () => {
    setSettingRunning(true);
    setSettingMessage('');
    setRunResult(null);
    try {
      const result = await runAutoCheck(restaurantId).unwrap();
      setRunResult(result);
      setSettingMessage(result?.message || 'Check completed.');
    } catch (err) {
      setSettingMessage('Auto requisition check failed. Try again.');
    } finally {
      setSettingRunning(false);
    }
  };

  useEffect(() => {
    if (!editingPlan) {
      setForm(EMPTY_FORM);
    } else {
      const start = editingPlan.startDate ? editingPlan.startDate.slice(0, 10) : '';
      const end = editingPlan.endDate ? editingPlan.endDate.slice(0, 10) : '';
      setForm({
        name: editingPlan.name || '',
        notes: editingPlan.notes || '',
        startDate: start,
        endDate: end,
        repeatDaily: editingPlan.repeatDaily ?? true,
        totalDays: editingPlan.totalDays || 1,
        selected: (editingPlan.items || []).map((i) => ({
          menuItemId: i.menuItemId,
          plannedQuantity: i.plannedQuantity || 1,
        })),
      });
      setAvailability(null);
    }
  }, [editingPlan]);

  const menuItems = useMemo(() => menuData?.items || [], [menuData]);

  const filteredMenuItems = useMemo(() => {
    if (!search.trim()) return menuItems;
    const q = search.toLowerCase();
    return menuItems.filter((i) => i.name.toLowerCase().includes(q));
  }, [menuItems, search]);

  const selectedIds = useMemo(() => new Set(form.selected.map((s) => s.menuItemId)), [form.selected]);

  const toggleItem = (menuItemId) => {
    setForm((prev) => {
      const exists = prev.selected.some((s) => s.menuItemId === menuItemId);
      const selected = exists
        ? prev.selected.filter((s) => s.menuItemId !== menuItemId)
        : [...prev.selected, { menuItemId, plannedQuantity: 1 }];
      return { ...prev, selected };
    });
    setAvailability(null);
  };

  const setQuantity = (menuItemId, plannedQuantity) => {
    setForm((prev) => ({
      ...prev,
      selected: prev.selected.map((s) =>
        s.menuItemId === menuItemId ? { ...s, plannedQuantity: Math.max(1, Number(plannedQuantity) || 1) } : s
      ),
    }));
    setAvailability(null);
  };

  const computeEndDate = (startDate, days) => {
    if (!startDate) return '';
    const d = new Date(`${startDate}T00:00:00`);
    d.setDate(d.getDate() + (Number(days) || 1) - 1);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  };

  const handleDaysChange = (totalDays) => {
    const days = Math.max(1, Number(totalDays) || 1);
    setForm((prev) => ({
      ...prev,
      totalDays: days,
      endDate: prev.startDate ? computeEndDate(prev.startDate, days) : prev.endDate,
    }));
    setAvailability(null);
  };

  const handleStartChange = (startDate) => {
    setForm((prev) => ({
      ...prev,
      startDate,
      endDate: startDate ? computeEndDate(startDate, prev.totalDays) : '',
    }));
    setAvailability(null);
  };

  const runAvailabilityCheck = async () => {
    if (form.selected.length === 0) return;
    setChecking(true);
    setError('');
    try {
      const result = await checkAvailability({
        restaurantId,
        items: form.selected,
        days: form.totalDays,
      }).unwrap();
      setAvailability(result);
    } catch (err) {
      setError('Availability check failed. Please try again.');
    } finally {
      setChecking(false);
    }
  };

  const handleSave = async () => {
    if (!form.name.trim()) {
      setError('Please enter a plan name.');
      return;
    }
    if (!form.startDate) {
      setError('Please choose a start date.');
      return;
    }
    if (form.selected.length === 0) {
      setError('Select at least one menu item.');
      return;
    }
    setSaving(true);
    setError('');
    const body = {
      name: form.name.trim(),
      notes: form.notes.trim() || undefined,
      startDate: form.startDate,
      endDate: form.endDate || form.startDate,
      repeatDaily: form.repeatDaily,
      items: form.selected,
    };
    try {
      if (editingPlan) {
        await updatePlan({ planId: editingPlan.id, body }).unwrap();
      } else {
        await createPlan({ restaurantId, body }).unwrap();
      }
      setMode('list');
      setEditingPlan(null);
    } catch (err) {
      setError('Failed to save the plan. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (plan) => {
    if (!window.confirm(`Delete plan "${plan.name}"?`)) return;
    await deletePlan(plan.id);
  };

  const handleStatusChange = async (plan, status) => {
    await updateStatus({ planId: plan.id, status });
  };

  if (!restaurantId) {
    return (
      <div className="p-6">
        <KitchenSubNav />
        <div className="rounded-2xl bg-amber-500/10 p-4 text-amber-600">Loading restaurant context...</div>
      </div>
    );
  }

  const openNew = () => {
    const today = new Date().toISOString().slice(0, 10);
    setEditingPlan(null);
    setForm({ ...EMPTY_FORM, startDate: today, endDate: today });
    setMode('editor');
  };

  const openEdit = (plan) => {
    setEditingPlan(plan);
    setMode('editor');
  };

  const availabilityForItem = (menuItemId) =>
    availability?.items?.find((i) => i.menuItemId === menuItemId);

  return (
    <div className="space-y-6">
      <KitchenSubNav />

      {mode === 'list' ? (
        <>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Plan Menu</h1>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Plan the menu for upcoming days and check if kitchen stock can cover it.
              </p>
            </div>
            <button
              onClick={openNew}
              className="rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-semibold text-white shadow-md shadow-amber-500/20 hover:bg-amber-600 transition-colors"
            >
              + New Plan
            </button>
          </div>

          {isLoading ? (
            <div className="flex h-48 items-center justify-center">
              <div className="h-8 w-8 animate-spin rounded-full border-4 border-amber-500 border-t-transparent"></div>
            </div>
          ) : plansError ? (
            <div className="rounded-2xl bg-red-500/10 p-4 text-red-500">Failed to load prep plans.</div>
          ) : plans.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center">
              <p className="text-slate-500 dark:text-slate-400">No menu plans yet.</p>
              <p className="mt-1 text-sm text-slate-400 dark:text-slate-500">
                Create your first plan to prepare the kitchen for upcoming days.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {plans.map((plan) => (
                <div
                  key={plan.id}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm space-y-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="font-bold text-slate-900 dark:text-white">{plan.name}</h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {new Date(plan.startDate).toLocaleDateString()} →{' '}
                        {new Date(plan.endDate).toLocaleDateString()} · {plan.totalDays}{' '}
                        {plan.totalDays === 1 ? 'day' : 'days'}
                        {plan.repeatDaily ? ' · Repeat daily' : ''}
                      </p>
                    </div>
                    <span
                      className={`inline-flex shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS_STYLES[plan.status] || STATUS_STYLES.DRAFT}`}
                    >
                      {STATUS_LABELS[plan.status] || plan.status}
                    </span>
                  </div>

                  <div>
                    <div className="flex flex-wrap gap-1.5">
                      {plan.items?.map((it) => (
                        <span
                          key={it.id}
                          className="inline-flex items-center gap-1 rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-300"
                        >
                          {it.menuItem?.name || it.menuItemId}
                          <span className="text-slate-400">x{it.plannedQuantity}</span>
                        </span>
                      ))}
                    </div>
                    {plan.notes && (
                      <p className="mt-2 text-xs text-slate-500 italic">{plan.notes}</p>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      onClick={() => openEdit(plan)}
                      className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                    >
                      Edit
                    </button>
                    {plan.status === 'DRAFT' && (
                      <button
                        onClick={() => handleStatusChange(plan, 'ACTIVE')}
                        className="rounded-lg bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20 transition-colors"
                      >
                        Activate
                      </button>
                    )}
                    {plan.status === 'ACTIVE' && (
                      <button
                        onClick={() => handleStatusChange(plan, 'COMPLETED')}
                        className="rounded-lg bg-sky-500/10 px-3 py-1.5 text-xs font-medium text-sky-600 dark:text-sky-400 hover:bg-sky-500/20 transition-colors"
                      >
                        Mark Completed
                      </button>
                    )}
                    {(plan.status === 'DRAFT' || plan.status === 'ACTIVE') && (
                      <button
                        onClick={() => handleStatusChange(plan, 'CANCELLED')}
                        className="rounded-lg border border-rose-200 dark:border-rose-800 px-3 py-1.5 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors"
                      >
                        Cancel
                      </button>
                    )}
                    <button
                      onClick={() => handleDelete(plan)}
                      className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-400 hover:text-rose-500 hover:border-rose-200 dark:hover:border-rose-800 transition-colors"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm space-y-5">
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                Auto Kitchen Request
              </h2>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Each day at the set time, the kitchen stock is checked against today's plan needs
                and the exact shortage is raised automatically as a kitchen request.
              </p>
            </div>

            {settingLoading ? (
              <div className="flex h-20 items-center justify-center">
                <div className="h-6 w-6 animate-spin rounded-full border-4 border-amber-500 border-t-transparent"></div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <label className="flex items-center gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-4 py-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settingForm.enabled}
                    onChange={(e) => setSettingForm((p) => ({ ...p, enabled: e.target.checked }))}
                    className="h-4 w-4 rounded border-slate-300 text-amber-500 focus:ring-amber-500"
                  />
                  <span className="text-sm font-medium text-slate-700 dark:text-slate-300">
                    Auto requisition enabled
                  </span>
                </label>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Daily Check Time
                  </label>
                  <input
                    type="time"
                    value={settingForm.checkTime}
                    onChange={(e) => setSettingForm((p) => ({ ...p, checkTime: e.target.value }))}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-4 py-2.5 text-sm text-slate-900 dark:text-white"
                  />
                </div>
                <div className="flex items-end gap-2">
                  <button
                    onClick={handleSaveSetting}
                    disabled={settingSaving}
                    className="rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-semibold text-white shadow-md shadow-amber-500/20 hover:bg-amber-600 transition-colors disabled:opacity-40"
                  >
                    {settingSaving ? 'Saving...' : 'Save'}
                  </button>
                  <button
                    onClick={handleRunAutoCheck}
                    disabled={settingRunning}
                    className="rounded-xl border border-indigo-200 dark:border-indigo-800 px-4 py-2.5 text-sm font-medium text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-500/10 transition-colors disabled:opacity-40"
                  >
                    {settingRunning ? 'Checking...' : 'Run Check Now'}
                  </button>
                </div>
              </div>
            )}

            {settingMessage && (
              <div className="rounded-xl bg-slate-100 dark:bg-slate-950/60 px-4 py-3 text-sm text-slate-600 dark:text-slate-300">
                {settingMessage}
              </div>
            )}

            {runResult && (
              <div className="space-y-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-4 text-sm">
                <p className="font-semibold text-slate-900 dark:text-white">
                  Result for {runResult.date}
                </p>
                <p className="text-slate-600 dark:text-slate-400">
                  Active plans: <b>{runResult.activePlans}</b> · Ingredients checked:{' '}
                  <b>{runResult.itemsChecked}</b> · Short: <b>{runResult.shortfalls?.length || 0}</b>
                </p>
                {runResult.shortfalls?.length > 0 && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="text-slate-400 uppercase">
                        <tr>
                          <th className="py-1 pr-2 font-semibold">Ingredient</th>
                          <th className="py-1 pr-2 text-right font-semibold">Needed</th>
                          <th className="py-1 pr-2 text-right font-semibold">In Kitchen</th>
                          <th className="py-1 text-right font-semibold">Request Qty</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {runResult.shortfalls.map((s) => (
                          <tr key={s.ingredientId || s.name}>
                            <td className="py-1.5 pr-2 text-slate-700 dark:text-slate-300">{s.name}</td>
                            <td className="py-1.5 pr-2 text-right text-slate-500">
                              {s.needed} {s.unit}
                            </td>
                            <td className="py-1.5 pr-2 text-right text-slate-500">
                              {s.available} {s.unit}
                            </td>
                            <td className="py-1.5 text-right font-semibold text-rose-600 dark:text-rose-400">
                              {s.shortfall} {s.unit}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                {runResult.requestNumber && (
                  <p className="rounded-lg bg-emerald-500/10 px-3 py-2 text-emerald-700 dark:text-emerald-400">
                    Auto kitchen request <span className="font-bold">{runResult.requestNumber}</span>{' '}
                    raised.
                  </p>
                )}
              </div>
            )}
          </div>
        </>
      ) : (
        <>
          <div className="flex items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
                {editingPlan ? `Edit Plan: ${editingPlan.name}` : 'New Menu Plan'}
              </h1>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Select menu items and set how many days this plan runs.
              </p>
            </div>
            <button
              onClick={() => {
                setMode('list');
                setEditingPlan(null);
              }}
              className="rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              ← Back
            </button>
          </div>

          {error && (
            <div className="rounded-2xl bg-rose-500/10 p-4 text-sm text-rose-600 dark:text-rose-400">{error}</div>
          )}

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            {/* Left: plan details */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm space-y-5">
              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Plan Name
                </label>
                <input
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                  placeholder="e.g. Weekly Lunch Special"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-4 py-2.5 text-sm text-slate-900 dark:text-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Start Date
                  </label>
                  <input
                    type="date"
                    value={form.startDate}
                    onChange={(e) => handleStartChange(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-4 py-2.5 text-sm text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-400">
                    For N Days
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={form.totalDays}
                    onChange={(e) => handleDaysChange(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-4 py-2.5 text-sm text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 px-4 py-3 text-sm text-slate-600 dark:text-slate-300">
                Runs from <span className="font-semibold">{form.startDate || '—'}</span> to{' '}
                <span className="font-semibold">{form.endDate || '—'}</span>
              </div>

              <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.repeatDaily}
                  onChange={(e) => setForm((p) => ({ ...p, repeatDaily: e.target.checked }))}
                  className="h-4 w-4 rounded border-slate-300 text-amber-500 focus:ring-amber-500"
                />
                Repeat the same menu for every day in the range
              </label>

              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Notes
                </label>
                <textarea
                  value={form.notes}
                  onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
                  rows="3"
                  placeholder="Optional notes for the kitchen staff..."
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-4 py-2.5 text-sm text-slate-900 dark:text-white"
                />
              </div>

              <div className="flex flex-col sm:flex-row gap-3">
                <button
                  onClick={runAvailabilityCheck}
                  disabled={checking || form.selected.length === 0}
                  className="rounded-xl bg-indigo-500 px-4 py-2.5 text-sm font-semibold text-white shadow-md shadow-indigo-500/20 hover:bg-indigo-600 transition-colors disabled:opacity-40"
                >
                  {checking ? 'Checking...' : 'Check Stock Availability'}
                </button>
                <button
                  onClick={handleSave}
                  disabled={saving}
                  className="rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-semibold text-white shadow-md shadow-amber-500/20 hover:bg-amber-600 transition-colors disabled:opacity-40"
                >
                  {saving ? 'Saving...' : editingPlan ? 'Save Changes' : 'Create Plan'}
                </button>
              </div>
            </div>

            {/* Right: menu selection */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h3 className="font-bold text-slate-900 dark:text-white">Select Menu Items</h3>
                <span className="rounded-full bg-amber-500/10 px-2.5 py-0.5 text-xs font-semibold text-amber-600 dark:text-amber-400">
                  {form.selected.length} selected
                </span>
              </div>

              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search menu items..."
                className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-4 py-2.5 text-sm text-slate-900 dark:text-white"
              />

              <div className="max-h-[420px] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800">
                {filteredMenuItems.length === 0 ? (
                  <p className="py-8 text-center text-sm text-slate-500">No menu items found.</p>
                ) : (
                  filteredMenuItems.map((item) => {
                    const selected = selectedIds.has(item.id);
                    const avail = availabilityForItem(item.id);
                    return (
                      <div
                        key={item.id}
                        className={`flex items-center gap-3 px-4 py-3 ${selected ? 'bg-amber-500/5' : ''}`}
                      >
                        <input
                          type="checkbox"
                          checked={selected}
                          onChange={() => toggleItem(item.id)}
                          className="h-4 w-4 rounded border-slate-300 text-amber-500 focus:ring-amber-500 shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-slate-900 dark:text-white">
                            {item.name}
                          </p>
                          <p className="text-xs text-slate-400">
                            ₹{item.price} · {item.foodType || 'VEG'}
                          </p>
                        </div>
                        {selected && (
                          <div className="flex items-center gap-2 shrink-0">
                            {avail && (
                              <span
                                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                  avail.available
                                    ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                                    : 'bg-rose-500/10 text-rose-600 dark:text-rose-400'
                                }`}
                              >
                                {avail.available ? 'IN STOCK' : 'SHORT'}
                              </span>
                            )}
                            <input
                              type="number"
                              min="1"
                              value={form.selected.find((s) => s.menuItemId === item.id)?.plannedQuantity || 1}
                              onChange={(e) => setQuantity(item.id, e.target.value)}
                              className="w-16 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-2 py-1 text-center text-xs text-slate-900 dark:text-white"
                              title="Planned quantity"
                            />
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          {/* Availability results */}
          {availability && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h3 className="font-bold text-slate-900 dark:text-white">Stock Availability Check</h3>
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                    {availability.summary?.available} available
                  </span>
                  <span className="rounded-full bg-rose-500/10 px-2.5 py-0.5 text-xs font-semibold text-rose-600 dark:text-rose-400">
                    {availability.summary?.insufficient} insufficient
                  </span>
                  {availability.summary?.noRecipe > 0 && (
                    <span className="rounded-full bg-amber-500/10 px-2.5 py-0.5 text-xs font-semibold text-amber-600 dark:text-amber-400">
                      {availability.summary?.noRecipe} no recipe
                    </span>
                  )}
                  {availability.days > 1 && (
                    <span className="rounded-full bg-slate-500/10 px-2.5 py-0.5 text-xs font-semibold text-slate-600 dark:text-slate-400">
                      ×{availability.days} days
                    </span>
                  )}
                </div>
              </div>

              <div className="space-y-4">
                {availability.items?.map((item) => (
                  <div
                    key={item.menuItemId}
                    className={`rounded-xl border p-4 ${
                      !item.hasRecipe
                        ? 'border-amber-200 dark:border-amber-800/60 bg-amber-500/5'
                        : item.available
                          ? 'border-emerald-200 dark:border-emerald-800/60 bg-emerald-500/5'
                          : 'border-rose-200 dark:border-rose-800/60 bg-rose-500/5'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="font-semibold text-slate-900 dark:text-white">{item.menuItemName}</p>
                        <p className="text-xs text-slate-500">
                          Planned qty: {item.plannedQuantity} {availability.days > 1 ? `× ${availability.days} days` : ''}
                          {!item.hasRecipe && ' · No recipe (BOM) mapped'}
                        </p>
                      </div>
                      {item.hasRecipe ? (
                        <span
                          className={`text-sm font-bold ${item.available ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}
                        >
                          {item.available ? '✓ Sufficient' : '✗ Insufficient'}
                        </span>
                      ) : (
                        <span className="text-sm font-bold text-amber-600 dark:text-amber-400">Recipe required</span>
                      )}
                    </div>
                    {!item.hasRecipe && (
                      <p className="mt-2 rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-400">
                        Configure the ingredients for this menu item in{' '}
                        <span className="font-bold">Inventory → Recipes (BOM)</span> so availability can be calculated.
                      </p>
                    )}
                    {item.ingredientChecks?.length > 0 && (
                      <table className="mt-3 w-full text-left text-xs">
                        <thead className="text-slate-400 uppercase">
                          <tr>
                            <th className="py-1 pr-2 font-semibold">Ingredient</th>
                            <th className="py-1 pr-2 text-right font-semibold">Per Portion</th>
                            <th className="py-1 pr-2 text-right font-semibold">Needed</th>
                            <th className="py-1 pr-2 text-right font-semibold">In Kitchen</th>
                            <th className="py-1 font-semibold">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {item.ingredientChecks.map((c) => (
                            <tr key={c.ingredientId || `${item.menuItemId}-${c.name}`}>
                              <td className="py-1.5 pr-2 text-slate-700 dark:text-slate-300">{c.name}</td>
                              <td className="py-1.5 pr-2 text-right text-slate-400">
                                {Math.round(c.perPortion * 100) / 100} {c.unit}
                              </td>
                              <td className="py-1.5 pr-2 text-right text-slate-500">
                                {Math.round(c.needed * 100) / 100} {c.unit}
                              </td>
                              <td className="py-1.5 pr-2 text-right text-slate-500">
                                {Math.round(c.available * 100) / 100} {c.unit}
                              </td>
                              <td className="py-1.5">
                                <span
                                  className={`font-semibold ${c.status ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}
                                >
                                  {c.status ? 'OK' : `Short ${Math.round((c.needed - c.available) * 100) / 100} ${c.unit}`}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                ))}

                {availability.ingredients?.length > 0 && (
                  <div className="mt-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                    <div className="border-b border-slate-200 dark:border-slate-800 px-4 py-3">
                      <p className="font-bold text-slate-900 dark:text-white">Total Ingredient Consumption</p>
                      <p className="text-xs text-slate-500">
                        Combined stock required across the whole plan, compared against kitchen inventory.
                      </p>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 dark:bg-slate-800/40 text-slate-400 uppercase">
                          <tr>
                            <th className="py-2 px-4 font-semibold">Ingredient</th>
                            <th className="py-2 px-4 text-right font-semibold">Needed / Day</th>
                            <th className="py-2 px-4 text-right font-semibold">Needed for Plan</th>
                            <th className="py-2 px-4 text-right font-semibold">In Kitchen</th>
                            <th className="py-2 px-4 font-semibold">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {availability.ingredients.map((ing) => (
                            <tr key={ing.itemId || ing.name} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                              <td className="py-2 px-4 text-slate-700 dark:text-slate-300 font-medium">{ing.name}</td>
                              <td className="py-2 px-4 text-right text-slate-500">
                                {ing.perDay} {ing.unit}
                              </td>
                              <td className="py-2 px-4 text-right text-slate-900 dark:text-white font-semibold">
                                {ing.neededForPlan} {ing.unit}
                              </td>
                              <td className="py-2 px-4 text-right text-slate-500">
                                {ing.kitchenStock} {ing.unit}
                              </td>
                              <td className="py-2 px-4">
                                <span
                                  className={`font-semibold ${ing.status ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}
                                >
                                  {ing.status ? 'OK' : `Short ${ing.deficit} ${ing.unit}`}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}