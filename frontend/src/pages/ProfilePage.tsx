import { LogOut, MapPin, Plus, Star, Trash2, User as UserIcon } from 'lucide-react';
import { FormEvent, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ApiError, apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { Address } from '../types';

export function ProfilePage() {
  const { user, logout, refreshProfile } = useAuth();
  const navigate = useNavigate();

  const [name, setName] = useState(user?.name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [profileMsg, setProfileMsg] = useState<string | null>(null);

  const [showAddrForm, setShowAddrForm] = useState(false);
  const [addrForm, setAddrForm] = useState({
    label: 'Home',
    fullName: user?.name || '',
    phone: user?.phone || '+1-555-0100',
    line1: '',
    line2: '',
    city: '',
    state: '',
    postalCode: '',
    country: 'US',
    isDefault: true,
  });
  const [addrError, setAddrError] = useState<string | null>(null);

  if (!user) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center">
        <p className="font-serif-display text-2xl">Please sign in to manage your profile.</p>
      </div>
    );
  }

  const handleProfileSave = async (e: FormEvent) => {
    e.preventDefault();
    setProfileMsg(null);
    await apiRequest('/auth/profile', {
      method: 'PATCH',
      body: JSON.stringify({ name, phone }),
    });
    await refreshProfile();
    setProfileMsg('Profile updated.');
  };

  const handleAddAddress = async (e: FormEvent) => {
    e.preventDefault();
    setAddrError(null);
    try {
      await apiRequest('/auth/addresses', {
        method: 'POST',
        body: JSON.stringify(addrForm),
      });
      await refreshProfile();
      setShowAddrForm(false);
      setAddrForm({
        ...addrForm,
        line1: '',
        line2: '',
        city: '',
        state: '',
        postalCode: '',
      });
    } catch (err) {
      setAddrError(err instanceof ApiError ? err.message : 'Failed to save address');
    }
  };

  const setDefaultAddress = async (addressId: string) => {
    await apiRequest(`/auth/addresses/${addressId}`, {
      method: 'PATCH',
      body: JSON.stringify({ isDefault: true }),
    });
    await refreshProfile();
  };

  const deleteAddress = async (addressId: string) => {
    await apiRequest(`/auth/addresses/${addressId}`, { method: 'DELETE' });
    await refreshProfile();
  };

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8 space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E2DDD5] pb-6">
        <div>
          <span className="font-mono-tech text-[11px] uppercase tracking-[0.18em] text-[#C85A32]">
            {user.role} ACCOUNT
          </span>
          <h1 className="font-serif-display mt-1 text-4xl">{user.name}</h1>
          <p className="font-mono-tech text-xs text-[#66625B]">{user.email}</p>
        </div>

        <button
          type="button"
          onClick={handleLogout}
          className="inline-flex items-center gap-2 rounded-xl border border-[#E2DDD5] bg-white px-4 py-2 text-xs font-semibold text-[#141413] hover:border-red-500 hover:text-red-600 cursor-pointer"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign Out
        </button>
      </div>

      <div className="grid gap-8 md:grid-cols-3">
        {/* Profile Form */}
        <div className="rounded-2xl border border-[#E2DDD5] bg-white p-6">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <UserIcon className="h-4 w-4 text-[#C85A32]" />
            <span>Personal Details</span>
          </div>

          <form onSubmit={handleProfileSave} className="mt-4 space-y-4">
            <div>
              <label className="block text-xs font-medium text-[#66625B]">Full Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#E2DDD5] px-3 py-2 text-sm focus:border-[#141413] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#66625B]">Phone Number</label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#E2DDD5] px-3 py-2 text-sm focus:border-[#141413] focus:outline-none"
              />
            </div>
            {profileMsg && <p className="text-xs text-[#2D6A4F]">{profileMsg}</p>}
            <button
              type="submit"
              className="w-full rounded-xl bg-[#141413] py-2.5 text-xs font-semibold uppercase tracking-wider text-white hover:bg-[#C85A32] cursor-pointer"
            >
              Save Profile
            </button>
          </form>
        </div>

        {/* Addresses */}
        <div className="md:col-span-2 rounded-2xl border border-[#E2DDD5] bg-white p-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <MapPin className="h-4 w-4 text-[#C85A32]" />
              <span>Saved Shipping Addresses</span>
            </div>
            <button
              type="button"
              onClick={() => setShowAddrForm((v) => !v)}
              className="inline-flex items-center gap-1 rounded-full bg-[#EFECE6] px-3 py-1.5 text-xs font-semibold text-[#141413] hover:bg-[#141413] hover:text-white cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Address
            </button>
          </div>

          {showAddrForm && (
            <form
              onSubmit={handleAddAddress}
              className="mt-4 grid gap-3 rounded-xl border border-[#E2DDD5] bg-[#FAF8F5] p-4 sm:grid-cols-2"
            >
              {addrError && (
                <p className="sm:col-span-2 text-xs text-red-600">{addrError}</p>
              )}
              <input
                required
                placeholder="Label (Home, Studio)"
                value={addrForm.label}
                onChange={(e) => setAddrForm({ ...addrForm, label: e.target.value })}
                className="rounded-lg border border-[#E2DDD5] bg-white px-3 py-2 text-xs"
              />
              <input
                required
                placeholder="Recipient Full Name"
                value={addrForm.fullName}
                onChange={(e) => setAddrForm({ ...addrForm, fullName: e.target.value })}
                className="rounded-lg border border-[#E2DDD5] bg-white px-3 py-2 text-xs"
              />
              <input
                required
                placeholder="Phone"
                value={addrForm.phone}
                onChange={(e) => setAddrForm({ ...addrForm, phone: e.target.value })}
                className="rounded-lg border border-[#E2DDD5] bg-white px-3 py-2 text-xs"
              />
              <input
                required
                placeholder="Street Line 1"
                value={addrForm.line1}
                onChange={(e) => setAddrForm({ ...addrForm, line1: e.target.value })}
                className="rounded-lg border border-[#E2DDD5] bg-white px-3 py-2 text-xs"
              />
              <input
                required
                placeholder="City"
                value={addrForm.city}
                onChange={(e) => setAddrForm({ ...addrForm, city: e.target.value })}
                className="rounded-lg border border-[#E2DDD5] bg-white px-3 py-2 text-xs"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  required
                  placeholder="State"
                  value={addrForm.state}
                  onChange={(e) => setAddrForm({ ...addrForm, state: e.target.value })}
                  className="rounded-lg border border-[#E2DDD5] bg-white px-3 py-2 text-xs"
                />
                <input
                  required
                  placeholder="Postal Code"
                  value={addrForm.postalCode}
                  onChange={(e) => setAddrForm({ ...addrForm, postalCode: e.target.value })}
                  className="rounded-lg border border-[#E2DDD5] bg-white px-3 py-2 text-xs"
                />
              </div>
              <div className="sm:col-span-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddrForm(false)}
                  className="rounded-lg border border-[#E2DDD5] bg-white px-3 py-1.5 text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-[#141413] px-4 py-1.5 text-xs font-semibold text-white cursor-pointer"
                >
                  Save Address
                </button>
              </div>
            </form>
          )}

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {user.addresses.map((addr: Address) => (
              <div
                key={addr._id}
                className={`rounded-xl border p-4 text-xs ${
                  addr.isDefault ? 'border-[#141413] bg-[#FAF8F5]' : 'border-[#E2DDD5]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono-tech font-semibold uppercase tracking-wider text-[#C85A32]">
                    {addr.label}
                  </span>
                  <div className="flex items-center gap-2">
                    {!addr.isDefault && (
                      <button
                        type="button"
                        onClick={() => void setDefaultAddress(addr._id)}
                        title="Set Default"
                        className="text-[#66625B] hover:text-[#141413] cursor-pointer"
                      >
                        <Star className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void deleteAddress(addr._id)}
                      title="Delete Address"
                      className="text-[#66625B] hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <p className="mt-1.5 font-semibold text-[#141413]">{addr.fullName}</p>
                <p className="text-[#66625B]">{addr.line1}</p>
                <p className="text-[#66625B]">
                  {addr.city}, {addr.state} {addr.postalCode}
                </p>
                <p className="font-mono-tech mt-1 text-[11px] text-[#66625B]">{addr.phone}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
