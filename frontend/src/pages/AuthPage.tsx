import { KeyRound, Shield, UserPlus } from 'lucide-react';
import { FormEvent, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ApiError } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';

export function AuthPage() {
  const { login, register } = useAuth();
  const { refreshCart } = useCart();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const redirect = searchParams.get('redirect') || '/';

  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (mode === 'login') {
        await login(email, password);
      } else {
        await register(name, email, password, phone || undefined);
      }
      await refreshCart();
      navigate(redirect);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Authentication failed');
    } finally {
      setSubmitting(false);
    }
  };

  const fillDemo = (role: 'CUSTOMER' | 'ADMIN') => {
    setMode('login');
    if (role === 'ADMIN') {
      setEmail('admin@aether.store');
      setPassword('Admin@12345');
    } else {
      setEmail('customer@aether.store');
      setPassword('Customer@12345');
    }
    setError(null);
  };

  return (
    <div className="mx-auto flex min-h-[calc(100vh-4rem)] max-w-md items-center px-4 py-12">
      <div className="w-full rounded-2xl border border-[#E2DDD5] bg-white p-8 shadow-sm animate-fade-up">
        <div className="text-center">
          <span className="font-mono-tech text-[10px] uppercase tracking-[0.2em] text-[#C85A32]">
            AETHER // ACCOUNT ACCESS
          </span>
          <h1 className="font-serif-display mt-2 text-3xl text-[#141413]">
            {mode === 'login' ? 'Welcome Back' : 'Create Account'}
          </h1>
          <p className="mt-1 text-xs text-[#66625B]">
            {mode === 'login'
              ? 'Sign in to access your persisted bag, addresses, and orders.'
              : 'Register for faster checkout and real-time order tracking.'}
          </p>
        </div>

        <div className="mt-6 grid grid-cols-2 rounded-xl bg-[#EFECE6] p-1">
          <button
            type="button"
            onClick={() => setMode('login')}
            className={`rounded-lg py-2 text-xs font-semibold transition-all cursor-pointer ${
              mode === 'login' ? 'bg-white text-[#141413] shadow-xs' : 'text-[#66625B]'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => setMode('register')}
            className={`rounded-lg py-2 text-xs font-semibold transition-all cursor-pointer ${
              mode === 'register' ? 'bg-white text-[#141413] shadow-xs' : 'text-[#66625B]'
            }`}
          >
            Register
          </button>
        </div>

        {error && (
          <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {mode === 'register' && (
            <>
              <div>
                <label className="block text-xs font-semibold text-[#141413]">Full Name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Marcus Sterling"
                  className="mt-1 w-full rounded-xl border border-[#E2DDD5] px-3.5 py-2.5 text-sm focus:border-[#141413] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#141413]">Phone (optional)</label>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+1-212-555-0199"
                  className="mt-1 w-full rounded-xl border border-[#E2DDD5] px-3.5 py-2.5 text-sm focus:border-[#141413] focus:outline-none"
                />
              </div>
            </>
          )}

          <div>
            <label className="block text-xs font-semibold text-[#141413]">Email Address</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@domain.com"
              className="mt-1 w-full rounded-xl border border-[#E2DDD5] px-3.5 py-2.5 text-sm focus:border-[#141413] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#141413]">Password</label>
            <input
              type="password"
              required
              minLength={mode === 'register' ? 8 : 1}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="mt-1 w-full rounded-xl border border-[#E2DDD5] px-3.5 py-2.5 text-sm focus:border-[#141413] focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#141413] py-3 text-xs font-semibold uppercase tracking-widest text-white hover:bg-[#C85A32] disabled:opacity-50 transition-colors cursor-pointer"
          >
            {mode === 'login' ? <KeyRound className="h-4 w-4" /> : <UserPlus className="h-4 w-4" />}
            <span>{submitting ? 'Authenticating...' : mode === 'login' ? 'Sign In' : 'Create Account'}</span>
          </button>
        </form>

        <div className="mt-6 border-t border-[#E2DDD5] pt-5">
          <p className="font-mono-tech text-[10px] uppercase tracking-wider text-[#66625B]">
            Quick Demo Credentials
          </p>
          <div className="mt-2.5 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => fillDemo('CUSTOMER')}
              className="rounded-xl border border-[#E2DDD5] bg-[#FAF8F5] px-3 py-2 text-left text-xs hover:border-[#141413] cursor-pointer"
            >
              <div className="font-semibold text-[#141413]">Demo Customer</div>
              <div className="font-mono-tech truncate text-[10px] text-[#66625B]">
                customer@aether.store
              </div>
            </button>
            <button
              type="button"
              onClick={() => fillDemo('ADMIN')}
              className="rounded-xl border border-[#E2DDD5] bg-[#FAF8F5] px-3 py-2 text-left text-xs hover:border-[#141413] cursor-pointer"
            >
              <div className="flex items-center gap-1 font-semibold text-[#141413]">
                <Shield className="h-3 w-3 text-[#C85A32]" />
                Demo Admin
              </div>
              <div className="font-mono-tech truncate text-[10px] text-[#66625B]">
                admin@aether.store
              </div>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
