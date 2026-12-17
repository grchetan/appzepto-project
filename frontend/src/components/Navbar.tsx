import { PackageCheck, ShieldCheck, ShoppingBag, User as UserIcon } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';

export function Navbar() {
  const { user } = useAuth();
  const { cart, setDrawerOpen } = useCart();
  const location = useLocation();
  const isAdminRoute = location.pathname.startsWith('/admin');

  const navLinkClass = (active: boolean) =>
    `text-xs uppercase tracking-[0.16em] font-semibold transition-colors ${
      active
        ? isAdminRoute
          ? 'text-[#E8845C]'
          : 'text-[#C85A32]'
        : isAdminRoute
          ? 'text-stone-300 hover:text-white'
          : 'text-[#66625B] hover:text-[#141413]'
    }`;

  return (
    <header
      className={`sticky top-0 z-40 border-b backdrop-blur-md transition-colors ${
        isAdminRoute
          ? 'border-stone-800 bg-[#141413]/95 text-stone-100'
          : 'border-[#E2DDD5] bg-[#FAF8F5]/90 text-[#141413]'
      }`}
    >
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-8">
          <Link to="/" className="flex items-baseline gap-2 group">
            <span className="font-serif-display text-2xl tracking-tight">AETHER</span>
            <span className="font-mono-tech text-[10px] uppercase tracking-[0.2em] text-[#C85A32]">
              // ATELIER
            </span>
          </Link>

          <nav className="hidden md:flex items-center gap-6">
            <Link to="/" className={navLinkClass(location.pathname === '/')}>
              Catalog
            </Link>
            {user && (
              <Link to="/orders" className={navLinkClass(location.pathname.startsWith('/orders'))}>
                Orders
              </Link>
            )}
            {user?.role === 'ADMIN' && (
              <Link to="/admin" className={navLinkClass(isAdminRoute)}>
                Operations Console
              </Link>
            )}
          </nav>
        </div>

        <div className="flex items-center gap-3">
          {user ? (
            <div className="flex items-center gap-2">
              {user.role === 'ADMIN' && !isAdminRoute && (
                <Link
                  to="/admin"
                  className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-[#141413]/20 bg-[#141413] px-3 py-1.5 text-[11px] font-medium tracking-wide text-white hover:bg-[#C85A32] hover:border-[#C85A32] transition-colors"
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Admin
                </Link>
              )}
              <Link
                to="/orders"
                className={`sm:hidden inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-xs border ${
                  isAdminRoute ? 'border-stone-700 text-stone-200' : 'border-[#E2DDD5] text-[#141413]'
                }`}
                title="Orders"
              >
                <PackageCheck className="h-3.5 w-3.5" />
              </Link>
              <Link
                to="/profile"
                className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                  isAdminRoute
                    ? 'border-stone-700 bg-stone-900 text-stone-200 hover:border-stone-500'
                    : 'border-[#E2DDD5] bg-white text-[#141413] hover:border-[#141413]'
                }`}
              >
                <UserIcon className="h-3.5 w-3.5 text-[#C85A32]" />
                <span className="max-w-[110px] truncate">{user.name.split(' ')[0]}</span>
              </Link>
            </div>
          ) : (
            <Link
              to="/auth"
              className="inline-flex items-center gap-1.5 rounded-full border border-[#141413] px-4 py-1.5 text-xs font-semibold uppercase tracking-wider hover:bg-[#141413] hover:text-white transition-colors"
            >
              Sign In
            </Link>
          )}

          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label="Open shopping bag"
            className={`relative inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
              isAdminRoute
                ? 'bg-stone-800 text-white hover:bg-stone-700'
                : 'bg-[#141413] text-[#FAF8F5] hover:bg-[#C85A32]'
            }`}
          >
            <ShoppingBag className="h-3.5 w-3.5" />
            <span>Bag</span>
            <span className="font-mono-tech inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[#FAF8F5]/20 px-1 text-[10px]">
              {cart?.itemCount ?? 0}
            </span>
          </button>
        </div>
      </div>
    </header>
  );
}
