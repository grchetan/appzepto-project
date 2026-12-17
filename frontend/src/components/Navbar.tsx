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
      active ? 'text-[#C85A32]' : 'text-[#66625B] hover:text-[#141413]'
    }`;

  return (
    <header className="sticky top-0 z-40 border-b border-[#E2DDD5] bg-[#FAF8F5]/95 text-[#141413] backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between px-4 sm:px-6 lg:px-10">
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
                className="sm:hidden inline-flex items-center gap-1 rounded-full border border-[#E2DDD5] px-2.5 py-1.5 text-xs text-[#141413]"
                title="Orders"
              >
                <PackageCheck className="h-3.5 w-3.5" />
              </Link>
              <Link
                to="/profile"
                className="inline-flex items-center gap-2 rounded-full border border-[#E2DDD5] bg-white px-3 py-1.5 text-xs font-medium text-[#141413] hover:border-[#141413] transition-colors"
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
            className="relative inline-flex items-center gap-2 rounded-full bg-[#141413] px-3.5 py-1.5 text-xs font-semibold text-[#FAF8F5] hover:bg-[#C85A32] transition-all cursor-pointer"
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
