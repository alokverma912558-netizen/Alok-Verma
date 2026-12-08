import React, { useMemo, useState } from 'react';
import { AlertTriangle, Plus } from 'lucide-react';
import type { AuthSession, BranchConfig, InventoryItem } from '../types';
import { formatCurrency } from '../utils/geo';

interface InventoryViewProps {
  branch: BranchConfig;
  inventory: InventoryItem[];
  session: AuthSession;
  apiCall: <T = unknown>(path: string, opts?: { method?: string; body?: unknown; token?: string }) => Promise<T>;
  onToast: (msg: string, tone?: 'success' | 'error') => void;
}

export const InventoryView: React.FC<InventoryViewProps> = ({
  branch,
  inventory,
  session,
  apiCall,
  onToast,
}) => {
  const [name, setName] = useState('');
  const [category, setCategory] = useState('Pantry');
  const [unit, setUnit] = useState<'kg' | 'L' | 'pcs' | 'pkt'>('kg');
  const [currentStock, setCurrentStock] = useState(10);
  const [minStock, setMinStock] = useState(4);
  const [costPerUnit, setCostPerUnit] = useState(120);
  const [showAdd, setShowAdd] = useState(false);

  const lowStock = useMemo(
    () => inventory.filter((i) => i.currentStock <= i.minStock),
    [inventory]
  );

  const totalValuation = useMemo(
    () => inventory.reduce((s, i) => s + i.currentStock * i.costPerUnit, 0),
    [inventory]
  );

  const adjustStock = async (item: InventoryItem, delta: number) => {
    try {
      await apiCall(`/api/inventory/${item.id}`, {
        method: 'PATCH',
        token: session.token,
        body: { addDelta: delta },
      });
      onToast(`${item.name} updated (${delta > 0 ? `+${delta}` : delta} ${item.unit}).`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Stock update failed.', 'error');
    }
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) {
      onToast('Ingredient ka sahi naam dalein (min 2 characters).', 'error');
      return;
    }
    if (!category.trim()) {
      onToast('Category dalein (e.g. Pantry, Dairy, Spices).', 'error');
      return;
    }
    if (!Number.isFinite(currentStock) || currentStock < 0 || !Number.isFinite(minStock) || minStock < 0 || !Number.isFinite(costPerUnit) || costPerUnit <= 0) {
      onToast('Stock, Min stock (0 ya zyada) aur Cost/unit (₹1 ya zyada) sahi se dalein.', 'error');
      return;
    }
    try {
      await apiCall('/api/inventory', {
        method: 'POST',
        token: session.token,
        body: {
          branchId: branch.id,
          name: name.trim(),
          category: category.trim(),
          unit,
          currentStock,
          minStock,
          costPerUnit,
        },
      });
      setName('');
      setShowAdd(false);
      onToast('Raw material added to inventory.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not add item.', 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3.5">
          <div className="text-xs text-slate-500">Tracked Ingredients</div>
          <div className="mt-1 text-xl font-display font-bold font-mono tabular-nums text-slate-900">
            {inventory.length}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3.5">
          <div className="text-xs text-slate-500">Low-Stock Alerts</div>
          <div
            className={`mt-1 text-xl font-display font-bold font-mono tabular-nums ${
              lowStock.length > 0 ? 'text-red-600' : 'text-emerald-700'
            }`}
          >
            {lowStock.length}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3.5">
          <div className="text-xs text-slate-500">Current Stock Value</div>
          <div className="mt-1 text-xl font-display font-bold font-mono tabular-nums text-slate-900">
            {formatCurrency(totalValuation)}
          </div>
        </div>
      </div>

      {lowStock.length > 0 && (
        <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 flex items-start gap-2.5 text-xs text-amber-900">
          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <div>
            <strong>Low stock alert:</strong>{' '}
            {lowStock.map((i) => `${i.name} (${i.currentStock} ${i.unit})`).join(' · ')}. Recipe auto-deduction runs on every fired KOT.
          </div>
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-display font-bold text-slate-900">
              Recipe-Based Raw Material Inventory
            </h2>
            <p className="text-xs text-slate-500">
              Quantities automatically deduct whenever POS, Waiter, QR, or online orders fire a KOT.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowAdd((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
          >
            <Plus className="w-3.5 h-3.5" /> Add Ingredient
          </button>
        </div>

        {showAdd && (
          <form
            onSubmit={handleAdd}
            className="p-4 bg-slate-50 border-b border-slate-200 grid grid-cols-2 md:grid-cols-6 gap-2.5 text-xs"
          >
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ingredient name"
              className="col-span-2 rounded-lg border border-slate-300 bg-white px-3 py-2"
            />
            <input
              type="text"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              placeholder="Category"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2"
            />
            <select
              value={unit}
              onChange={(e) => setUnit(e.target.value as 'kg' | 'L' | 'pcs' | 'pkt')}
              className="rounded-lg border border-slate-300 bg-white px-2 py-2"
            >
              <option value="kg">kg</option>
              <option value="L">L</option>
              <option value="pcs">pcs</option>
              <option value="pkt">pkt</option>
            </select>
            <input
              type="number"
              min={0}
              step="0.1"
              value={currentStock}
              onChange={(e) => setCurrentStock(Number(e.target.value) || 0)}
              placeholder="Stock"
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono"
            />
            <div className="flex gap-1.5">
              <input
                type="number"
                min={0}
                value={minStock}
                onChange={(e) => setMinStock(Number(e.target.value) || 0)}
                placeholder="Min"
                className="w-1/2 rounded-lg border border-slate-300 bg-white px-2 py-2 font-mono"
              />
              <input
                type="number"
                min={0}
                value={costPerUnit}
                onChange={(e) => setCostPerUnit(Number(e.target.value) || 0)}
                placeholder="₹/unit"
                className="w-1/2 rounded-lg border border-slate-300 bg-white px-2 py-2 font-mono"
              />
            </div>
            <div className="col-span-2 md:col-span-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg bg-slate-900 text-white font-semibold"
              >
                Save Ingredient
              </button>
            </div>
          </form>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-4 text-left font-medium">Ingredient</th>
                <th className="py-2.5 px-3 text-left font-medium">Category</th>
                <th className="py-2.5 px-3 text-right font-medium">On Hand</th>
                <th className="py-2.5 px-3 text-right font-medium">Min Level</th>
                <th className="py-2.5 px-3 text-left font-medium">Status</th>
                <th className="py-2.5 px-3 text-right font-medium">Value</th>
                <th className="py-2.5 px-4 text-right font-medium">Quick Restock</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {inventory.map((i) => {
                const isLow = i.currentStock <= i.minStock;
                return (
                  <tr key={i.id} className={isLow ? 'bg-red-50/40' : 'hover:bg-slate-50'}>
                    <td className="py-2.5 px-4 font-semibold text-slate-900">{i.name}</td>
                    <td className="py-2.5 px-3 text-slate-600">{i.category}</td>
                    <td className="py-2.5 px-3 text-right font-mono font-bold tabular-nums">
                      {i.currentStock} {i.unit}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-500">
                      {i.minStock} {i.unit}
                    </td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`font-semibold ${
                          isLow ? 'text-red-600' : 'text-emerald-700'
                        }`}
                      >
                        {isLow ? 'Low Stock' : 'Healthy'}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                      {formatCurrency(i.currentStock * i.costPerUnit)}
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap space-x-1">
                      <button
                        type="button"
                        onClick={() => adjustStock(i, -1)}
                        className="px-2 py-1 rounded border border-slate-200 bg-white hover:bg-slate-100 font-mono"
                      >
                        -1
                      </button>
                      <button
                        type="button"
                        onClick={() => adjustStock(i, 2)}
                        className="px-2 py-1 rounded border border-slate-200 bg-white hover:bg-slate-100 font-mono"
                      >
                        +2
                      </button>
                      <button
                        type="button"
                        onClick={() => adjustStock(i, 5)}
                        className="px-2 py-1 rounded bg-slate-900 text-white hover:bg-slate-800 font-mono"
                      >
                        +5 {i.unit}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
