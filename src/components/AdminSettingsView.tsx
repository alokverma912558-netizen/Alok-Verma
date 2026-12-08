import React, { useState } from 'react';
import { Building2, Plus, Save, Trash2 } from 'lucide-react';
import { syncBranchToFirestore } from '../lib/firebase';
import type { AuthSession, BranchConfig, DiningTable, MenuItem, SpiceLevel } from '../types';
import { formatCurrency } from '../utils/geo';
import { isValidBranchCode, isValidGstin, isValidMobile } from '../utils/validation';
import { BranchAddress } from './BrandMark';
import { StaffPasswordsManager } from './StaffPasswordsManager';

interface AdminSettingsViewProps {
  branch: BranchConfig;
  branches: BranchConfig[];
  menuItems: MenuItem[];
  tables: DiningTable[];
  session: AuthSession;
  onSelectBranch: (id: string) => void;
  apiCall: <T = unknown>(path: string, opts?: { method?: string; body?: unknown; token?: string }) => Promise<T>;
  onToast: (msg: string, tone?: 'success' | 'error') => void;
}

export const AdminSettingsView: React.FC<AdminSettingsViewProps> = ({
  branch,
  branches,
  menuItems,
  tables,
  session,
  onSelectBranch,
  apiCall,
  onToast,
}) => {
  const isOwner = Boolean(session.canSwitchRoles && session.role === 'super_admin');
  const [subTab, setSubTab] = useState<'branch' | 'menu' | 'tables' | 'franchise' | 'staff'>('branch');
  const [form, setForm] = useState<BranchConfig>(branch);
  const [saving, setSaving] = useState(false);

  // New Menu Item
  const [mName, setMName] = useState('');
  const [mCat, setMCat] = useState('Main Course');
  const [mPrice, setMPrice] = useState(250);
  const [mVeg, setMVeg] = useState(true);
  const [mSpice, setMSpice] = useState<SpiceLevel>('Medium');
  const [mDesc, setMDesc] = useState('');

  // New Table
  const [tNumber, setTNumber] = useState(`T${tables.length + 1}`);
  const [tZone, setTZone] = useState<DiningTable['zone']>('Main Hall');
  const [tSeats, setTSeats] = useState(4);

  // New Branch
  const [bName, setBName] = useState('');
  const [bCode, setBCode] = useState('');
  const [bPrefix, setBPrefix] = useState('');
  const [bHighlight, setBHighlight] = useState('');
  const [bSuffix, setBSuffix] = useState('Uttar Pradesh');

  const saveBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.name.trim().length < 2) {
      onToast('Restaurant ka sahi naam dalein (min 2 characters).', 'error');
      return;
    }
    if (!isValidBranchCode(form.code)) {
      onToast('Sahi Branch Code dalein (e.g. SB-GOP-01).', 'error');
      return;
    }
    if (!isValidMobile(form.phone)) {
      onToast('Sahi 10-digit contact phone number dalein.', 'error');
      return;
    }
    if (form.whatsapp.trim() && !isValidMobile(form.whatsapp)) {
      onToast('Sahi 10-digit WhatsApp number dalein.', 'error');
      return;
    }
    if (form.gstin.trim() && !isValidGstin(form.gstin)) {
      onToast('GSTIN format galat hai (15 characters, e.g. 09AABCS1429B1Z5).', 'error');
      return;
    }
    if (form.addressHighlight.trim().length < 2) {
      onToast('Address highlight city/area dalein (e.g. GOPIGANJ).', 'error');
      return;
    }
    const gst = Number(form.gstRatePercent);
    if (!Number.isFinite(gst) || gst < 0 || gst > 28) {
      onToast('GST rate 0% se 28% ke beech hona chahiye.', 'error');
      return;
    }
    const radius = Number(form.geofenceRadiusMeters);
    if (!Number.isFinite(radius) || radius < 10) {
      onToast('Geofence radius kam se kam 10 meters hona chahiye.', 'error');
      return;
    }
    setSaving(true);
    try {
      const res = await apiCall<{ branch: BranchConfig }>(`/api/branches/${branch.id}`, {
        method: 'PATCH',
        token: session.token,
        body: {
          name: form.name,
          code: form.code,
          tagline: form.tagline,
          logoUrl: form.logoUrl,
          phone: form.phone,
          whatsapp: form.whatsapp,
          gstin: form.gstin,
          addressPrefix: form.addressPrefix,
          addressHighlight: form.addressHighlight,
          addressSuffix: form.addressSuffix,
          geofenceLat: Number(form.geofenceLat),
          geofenceLng: Number(form.geofenceLng),
          geofenceRadiusMeters: Number(form.geofenceRadiusMeters),
          wifiSsid: form.wifiSsid,
          wifiPassword: form.wifiPassword,
          gstRatePercent: Number(form.gstRatePercent),
          activeOffer: form.activeOffer,
          allowRemoteQrPreview: form.allowRemoteQrPreview,
          kitchenOpenTime: form.kitchenOpenTime || '10:00',
          kitchenCloseTime: form.kitchenCloseTime || '23:00',
          kitchenAutoSchedule: form.kitchenAutoSchedule ?? true,
        },
      });
      onToast('Branch profile saved & synced across all QR links!', 'success');
      syncBranchToFirestore(res.branch).catch(() => {});
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Save failed.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const addMenuItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mName.trim().length < 2) {
      onToast('Dish ka sahi naam dalein (min 2 characters).', 'error');
      return;
    }
    if (!mCat.trim()) {
      onToast('Category select ya type karein.', 'error');
      return;
    }
    const priceNum = Number(mPrice);
    if (!Number.isFinite(priceNum) || priceNum <= 0) {
      onToast('Dish ka sahi price dalein (₹1 ya usse zyada).', 'error');
      return;
    }
    try {
      await apiCall('/api/menu', {
        method: 'POST',
        token: session.token,
        body: {
          branchId: branch.id,
          name: mName.trim(),
          category: mCat,
          price: Number(mPrice),
          isVeg: mVeg,
          defaultSpice: mSpice,
          description: mDesc.trim(),
          available: true,
        },
      });
      setMName('');
      setMDesc('');
      onToast('Dish added — now live on POS, Waiter & all Table QR codes!', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to add dish.', 'error');
    }
  };

  const toggleAvailability = async (item: MenuItem) => {
    await apiCall(`/api/menu/${item.id}`, {
      method: 'PATCH',
      token: session.token,
      body: { available: !item.available },
    });
  };

  const updatePrice = async (item: MenuItem, newPrice: number) => {
    if (isNaN(newPrice) || newPrice < 0) return;
    await apiCall(`/api/menu/${item.id}`, {
      method: 'PATCH',
      token: session.token,
      body: { price: newPrice },
    });
    onToast(`Updated ${item.name} to ${formatCurrency(newPrice)}.`, 'success');
  };

  const addTable = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanNum = tNumber.trim().toUpperCase();
    if (!cleanNum || !/^[A-Z0-9-]{1,10}$/.test(cleanNum)) {
      onToast('Sahi Table Number dalein (e.g. T1, T12, VIP1).', 'error');
      return;
    }
    if (tables.some((t) => t.number.toUpperCase() === cleanNum)) {
      onToast(`Table ${cleanNum} pehle se maujood hai.`, 'error');
      return;
    }
    const seatsNum = Number(tSeats);
    if (!Number.isFinite(seatsNum) || seatsNum < 1 || seatsNum > 30) {
      onToast('Seats 1 se 30 ke beech honi chahiye.', 'error');
      return;
    }
    try {
      await apiCall('/api/tables', {
        method: 'POST',
        token: session.token,
        body: { branchId: branch.id, number: cleanNum, zone: tZone, seats: seatsNum },
      });
      setTNumber(`T${tables.length + 2}`);
      onToast('Table added with dynamic QR code ready!', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to add table.', 'error');
    }
  };

  const addBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (bName.trim().length < 2) {
      onToast('New branch ka sahi naam dalein (min 2 characters).', 'error');
      return;
    }
    if (!isValidBranchCode(bCode)) {
      onToast('Sahi Branch Code dalein (e.g. SB-VNS-02).', 'error');
      return;
    }
    if (bHighlight.trim().length < 2) {
      onToast('Branch city / highlight area dalein.', 'error');
      return;
    }
    try {
      const res = await apiCall<{ branch: BranchConfig }>('/api/branches', {
        method: 'POST',
        token: session.token,
        body: {
          name: bName.trim(),
          code: bCode.trim().toUpperCase(),
          addressPrefix: bPrefix.trim(),
          addressHighlight: bHighlight.trim(),
          addressSuffix: bSuffix.trim(),
          phone: branch.phone,
        },
      });
      onSelectBranch(res.branch.id);
      setBName('');
      setBCode('');
      onToast(`Branch ${res.branch.name} created!`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not create branch.', 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit overflow-x-auto">
        {[
          { id: 'branch' as const, label: 'Restaurant, Wi-Fi & Geofence' },
          { id: 'menu' as const, label: `Menu Manager (${menuItems.length})` },
          { id: 'tables' as const, label: `Tables (${tables.length})` },
          { id: 'franchise' as const, label: `Branches (${branches.length})` },
          ...(isOwner ? [{ id: 'staff' as const, label: 'Staff & Passwords' }] : []),
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id)}
            className={`px-3.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
              subTab === t.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {subTab === 'branch' && (
        <form onSubmit={saveBranch} className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <label className="space-y-1">
              <span className="font-medium text-slate-600">Restaurant Name</span>
              <input
                type="text"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </label>
            <label className="space-y-1">
              <span className="font-medium text-slate-600">Branch Code / ID</span>
              <input
                type="text"
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
              />
            </label>
            <label className="space-y-1">
              <span className="font-medium text-slate-600">Contact &amp; WhatsApp Display</span>
              <input
                type="text"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
              />
            </label>
            <label className="space-y-1">
              <span className="font-medium text-slate-600">GSTIN</span>
              <input
                type="text"
                value={form.gstin}
                onChange={(e) => setForm({ ...form, gstin: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
              />
            </label>
            <label className="space-y-1 md:col-span-2">
              <span className="font-medium text-slate-600">Logo URL (leave default for Spicy Bite circular mark)</span>
              <input
                type="text"
                value={form.logoUrl}
                onChange={(e) => setForm({ ...form, logoUrl: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
              />
            </label>
          </div>

          <div className="pt-4 border-t border-slate-200 space-y-3">
            <div className="text-xs font-semibold text-slate-800">
              Address Styling (with Highlighted City / Locality)
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <input
                type="text"
                value={form.addressPrefix}
                onChange={(e) => setForm({ ...form, addressPrefix: e.target.value })}
                placeholder="Prefix"
                className="rounded-lg border border-slate-300 px-3 py-2"
              />
              <input
                type="text"
                value={form.addressHighlight}
                onChange={(e) => setForm({ ...form, addressHighlight: e.target.value })}
                placeholder="Highlighted Word (GOPIGANJ)"
                className="rounded-lg border border-slate-300 px-3 py-2 font-bold"
              />
              <input
                type="text"
                value={form.addressSuffix}
                onChange={(e) => setForm({ ...form, addressSuffix: e.target.value })}
                placeholder="Suffix"
                className="rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
              <div className="text-[11px] text-slate-400 mb-1">Live Preview:</div>
              <BranchAddress branch={form} size="sm" />
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <label className="space-y-1">
              <span className="font-medium text-slate-600">Guest Wi-Fi SSID</span>
              <input
                type="text"
                value={form.wifiSsid}
                onChange={(e) => setForm({ ...form, wifiSsid: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono"
              />
            </label>
            <label className="space-y-1">
              <span className="font-medium text-slate-600">Guest Wi-Fi Password</span>
              <input
                type="text"
                value={form.wifiPassword}
                onChange={(e) => setForm({ ...form, wifiPassword: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono"
              />
            </label>
            <label className="space-y-1">
              <span className="font-medium text-slate-600">GST Rate (%)</span>
              <input
                type="number"
                min={0}
                max={28}
                step="0.5"
                value={form.gstRatePercent}
                onChange={(e) => setForm({ ...form, gstRatePercent: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono"
              />
            </label>
            <label className="space-y-1">
              <span className="font-medium text-slate-600">Geofence Latitude</span>
              <input
                type="number"
                step="0.0001"
                value={form.geofenceLat}
                onChange={(e) => setForm({ ...form, geofenceLat: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono"
              />
            </label>
            <label className="space-y-1">
              <span className="font-medium text-slate-600">Geofence Longitude</span>
              <input
                type="number"
                step="0.0001"
                value={form.geofenceLng}
                onChange={(e) => setForm({ ...form, geofenceLng: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono"
              />
            </label>
            <label className="space-y-1">
              <span className="font-medium text-slate-600">Allowed Radius (meters)</span>
              <input
                type="number"
                min={20}
                max={5000}
                value={form.geofenceRadiusMeters}
                onChange={(e) => setForm({ ...form, geofenceRadiusMeters: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono"
              />
            </label>
            <label className="space-y-1">
              <span className="font-medium text-slate-600">Kitchen Open Time (IST)</span>
              <input
                type="time"
                value={form.kitchenOpenTime || '10:00'}
                onChange={(e) => setForm({ ...form, kitchenOpenTime: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono"
              />
            </label>
            <label className="space-y-1">
              <span className="font-medium text-slate-600">Kitchen Close Time (IST)</span>
              <input
                type="time"
                value={form.kitchenCloseTime || '23:00'}
                onChange={(e) => setForm({ ...form, kitchenCloseTime: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono"
              />
            </label>
            <label className="flex items-center gap-2.5 self-end rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={form.kitchenAutoSchedule ?? true}
                onChange={(e) => setForm({ ...form, kitchenAutoSchedule: e.target.checked })}
                className="rounded border-slate-300 text-blue-600"
              />
              <span className="text-xs font-medium text-slate-700 leading-tight">
                Auto Online/Offline KDS by schedule
              </span>
            </label>
            <label className="space-y-1 md:col-span-3">
              <span className="font-medium text-slate-600">Active Offer Banner (synced to QR &amp; Storefront)</span>
              <input
                type="text"
                value={form.activeOffer}
                onChange={(e) => setForm({ ...form, activeOffer: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </label>
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-700 select-none">
            <input
              type="checkbox"
              checked={form.allowRemoteQrPreview}
              onChange={(e) => setForm({ ...form, allowRemoteQrPreview: e.target.checked })}
              className="rounded border-slate-300"
            />
            Allow &quot;Simulate In-Premises&quot; button on Table QR Portal for remote staff testing (turn off for strict physical Gopiganj lock)
          </label>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Saving...' : 'Save & Sync Live'}
            </button>
          </div>
        </form>
      )}

      {subTab === 'menu' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <form onSubmit={addMenuItem} className="p-4 bg-slate-50 border-b border-slate-200 grid grid-cols-1 sm:grid-cols-6 gap-2.5 text-xs">
            <input
              type="text"
              required
              value={mName}
              onChange={(e) => setMName(e.target.value)}
              placeholder="New dish name"
              className="sm:col-span-2 rounded-lg border border-slate-300 bg-white px-3 py-2"
            />
            <input
              type="text"
              value={mCat}
              onChange={(e) => setMCat(e.target.value)}
              placeholder="Category"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2"
            />
            <input
              type="number"
              min={0}
              value={mPrice}
              onChange={(e) => setMPrice(Number(e.target.value))}
              placeholder="Price ₹"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono"
            />
            <select
              value={mSpice}
              onChange={(e) => setMSpice(e.target.value as SpiceLevel)}
              className="rounded-lg border border-slate-300 bg-white px-2 py-2"
            >
              <option>Mild</option>
              <option>Medium</option>
              <option>Spicy</option>
              <option>Extra Spicy</option>
            </select>
            <label className="flex items-center gap-2 px-2">
              <input type="checkbox" checked={mVeg} onChange={(e) => setMVeg(e.target.checked)} />
              Veg
            </label>
            <input
              type="text"
              value={mDesc}
              onChange={(e) => setMDesc(e.target.value)}
              placeholder="Short description"
              className="sm:col-span-5 rounded-lg border border-slate-300 bg-white px-3 py-2"
            />
            <button type="submit" className="rounded-lg bg-blue-600 text-white font-semibold px-3 py-2 hover:bg-blue-700 inline-flex items-center justify-center gap-1">
              <Plus className="w-3.5 h-3.5" /> Add Dish
            </button>
          </form>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="py-2.5 px-4 text-left font-medium">Dish</th>
                  <th className="py-2.5 px-3 text-left font-medium">Category</th>
                  <th className="py-2.5 px-3 text-right font-medium">Price (₹)</th>
                  <th className="py-2.5 px-3 text-center font-medium">Availability</th>
                  <th className="py-2.5 px-4 text-right font-medium">Remove</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {menuItems.map((m) => (
                  <tr key={m.id}>
                    <td className="py-2.5 px-4 font-semibold text-slate-900">
                      {m.name} <span className="font-normal text-slate-400">· {m.isVeg ? 'Veg' : 'Non-Veg'}</span>
                    </td>
                    <td className="py-2.5 px-3 text-slate-600">{m.category}</td>
                    <td className="py-2.5 px-3 text-right">
                      <input
                        type="number"
                        defaultValue={m.price}
                        onBlur={(e) => {
                          const val = Number(e.target.value);
                          if (val !== m.price) updatePrice(m, val);
                        }}
                        className="w-20 text-right rounded border border-slate-200 px-2 py-1 font-mono tabular-nums"
                      />
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <button
                        type="button"
                        onClick={() => toggleAvailability(m)}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-semibold ${
                          m.available ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {m.available ? 'Available' : 'Sold Out'}
                      </button>
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => apiCall(`/api/menu/${m.id}`, { method: 'DELETE', token: session.token })}
                        className="p-1 text-slate-400 hover:text-red-600"
                        aria-label={`Delete ${m.name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'tables' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <form onSubmit={addTable} className="flex flex-wrap items-center gap-2.5 text-xs">
            <input
              type="text"
              required
              value={tNumber}
              onChange={(e) => setTNumber(e.target.value)}
              placeholder="T13"
              className="w-28 rounded-lg border border-slate-300 px-3 py-2 font-mono"
            />
            <select
              value={tZone}
              onChange={(e) => setTZone(e.target.value as DiningTable['zone'])}
              className="rounded-lg border border-slate-300 px-3 py-2 bg-white"
            >
              <option>Main Hall</option>
              <option>Family AC</option>
              <option>Booth</option>
              <option>Terrace</option>
            </select>
            <input
              type="number"
              min={1}
              max={20}
              value={tSeats}
              onChange={(e) => setTSeats(Number(e.target.value))}
              className="w-24 rounded-lg border border-slate-300 px-3 py-2 font-mono"
            />
            <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 text-white font-semibold hover:bg-blue-700">
              + Add Table
            </button>
          </form>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            {tables.map((t) => (
              <div key={t.id} className="border border-slate-200 rounded-lg p-3 flex items-center justify-between">
                <div>
                  <div className="font-mono font-bold text-slate-900">{t.number}</div>
                  <div className="text-slate-500">{t.zone} · {t.seats} seats</div>
                </div>
                <button
                  type="button"
                  onClick={() => apiCall(`/api/tables/${t.id}`, { method: 'DELETE', token: session.token })}
                  className="p-1 text-slate-400 hover:text-red-600"
                  aria-label={`Delete ${t.number}`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {subTab === 'franchise' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {branches.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => onSelectBranch(b.id)}
                className={`text-left rounded-xl border p-4 transition-colors ${
                  b.id === branch.id ? 'border-blue-600 bg-blue-50/40' : 'border-slate-200 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-blue-600" />
                  <span className="font-display font-bold text-sm text-slate-900">{b.name}</span>
                  <span className="font-mono text-xs text-slate-500">· {b.code}</span>
                </div>
                <BranchAddress branch={b} size="xs" className="mt-1.5" />
              </button>
            ))}
          </div>

          <form onSubmit={addBranch} className="pt-4 border-t border-slate-200 space-y-3 text-xs">
            <div className="font-semibold text-slate-800">Add New Multi-Tenant Franchise Branch</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="text"
                required
                value={bName}
                onChange={(e) => setBName(e.target.value)}
                placeholder="Branch Name (e.g., Spicy Bite Bhadohi)"
                className="rounded-lg border border-slate-300 px-3 py-2"
              />
              <input
                type="text"
                required
                value={bCode}
                onChange={(e) => setBCode(e.target.value)}
                placeholder="Code (e.g., SB-BHD-02)"
                className="rounded-lg border border-slate-300 px-3 py-2 font-mono"
              />
              <input
                type="text"
                required
                value={bPrefix}
                onChange={(e) => setBPrefix(e.target.value)}
                placeholder="Street Address Prefix"
                className="rounded-lg border border-slate-300 px-3 py-2"
              />
              <input
                type="text"
                required
                value={bHighlight}
                onChange={(e) => setBHighlight(e.target.value)}
                placeholder="City Highlight (e.g., BHADOHI)"
                className="rounded-lg border border-slate-300 px-3 py-2 font-bold"
              />
            </div>
            <button type="submit" className="px-4 py-2 rounded-lg bg-slate-900 text-white font-semibold hover:bg-slate-800">
              Create Branch
            </button>
          </form>
        </div>
      )}

      {subTab === 'staff' && isOwner && (
        <StaffPasswordsManager session={session} apiCall={apiCall} onToast={onToast} />
      )}
    </div>
  );
};
