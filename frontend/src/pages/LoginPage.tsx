import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ShieldCheck } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '../stores/useAuthStore';
import { ForgeLogo } from '../components/common/UiFeedback';

const loginSchema = z.object({
  email: z.string().email('Enter a valid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
});

type LoginFormValues = z.infer<typeof loginSchema>;

const DEMO_USERS = [
  { label: 'Admin', email: 'admin@forgesphere.local', pass: 'ForgeAdmin!2026' },
  { label: 'Factory Mgr', email: 'manager@forgesphere.local', pass: 'ForgeManager!2026' },
  { label: 'Maint Eng', email: 'maintenance@forgesphere.local', pass: 'ForgeMaint!2026' },
  { label: 'Prod Mgr', email: 'production@forgesphere.local', pass: 'ForgeProd!2026' },
  { label: 'Analyst', email: 'analyst@forgesphere.local', pass: 'ForgeAnalyst!2026' },
];

export const LoginPage: React.FC = () => {
  const navigate = useNavigate();
  const { login, register: registerUser, isLoading, error, clearError } = useAuthStore();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  const onSubmit = async (values: LoginFormValues) => {
    clearError();
    if (mode === 'login') {
      await login(values.email, values.password);
    } else {
      await registerUser(name || 'Plant Operator', values.email, values.password, 'Analyst');
    }
    navigate('/');
  };

  return (
    <main className="flex min-h-[100dvh] items-center justify-center bg-[#101418] px-3 py-6 sm:px-4 sm:py-10">
      <div className="grid w-full max-w-4xl overflow-hidden rounded-xl border border-[#34414C] bg-[#171D23] shadow-2xl md:grid-cols-2">
        {/* Brand Panel */}
        <div className="flex flex-col justify-between border-b border-[#34414C] bg-[#202830] p-5 sm:p-8 md:border-b-0 md:border-r">
          <div>
            <ForgeLogo />
            <h1 className="mt-5 sm:mt-6 text-xl sm:text-2xl font-bold text-[#F3F6F8]">
              The Self-Learning Industrial Factory
            </h1>
            <p className="mt-2 text-sm text-[#9BAAB6]">
              Monitor. Predict. Optimize. Evolve. Real-time automotive digital twin, statistical
              anomaly intelligence, OR-Tools scheduling, and Groq Factory Copilot.
            </p>
          </div>

          <div className="mt-8 space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#00D5FF]">
              <ShieldCheck className="h-4 w-4" />
              <span>Local Development Demo Credentials</span>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {DEMO_USERS.map((u) => (
                <button
                  key={u.email}
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setValue('email', u.email);
                    setValue('password', u.pass);
                  }}
                  className="rounded border border-[#34414C] bg-[#171D23] px-2.5 py-2 text-left text-xs transition hover:border-[#00D5FF]"
                >
                  <div className="font-semibold text-[#F3F6F8]">{u.label}</div>
                  <div className="truncate text-[10px] text-[#9BAAB6]">{u.email}</div>
                </button>
              ))}
            </div>
            <p className="text-[11px] text-[#9BAAB6]">
              Demo accounts are seeded strictly for local simulation and testing.
            </p>
          </div>
        </div>

        {/* Form Panel */}
        <div className="p-5 sm:p-8">
          <div role="tablist" aria-label="Authentication mode" className="flex gap-2 border-b border-[#34414C] pb-4">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              onClick={() => setMode('login')}
              className={`rounded px-3 py-1.5 text-xs font-semibold ${
                mode === 'login' ? 'bg-[#00D5FF] text-[#101418]' : 'text-[#9BAAB6]'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'register'}
              onClick={() => setMode('register')}
              className={`rounded px-3 py-1.5 text-xs font-semibold ${
                mode === 'register' ? 'bg-[#00D5FF] text-[#101418]' : 'text-[#9BAAB6]'
              }`}
            >
              Register Operator
            </button>
          </div>

          <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-4" noValidate>
            {mode === 'register' && (
              <div>
                <label htmlFor="login-name" className="block text-xs font-medium text-[#9BAAB6]">
                  Full Name
                </label>
                <input
                  id="login-name"
                  type="text"
                  autoComplete="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Alex Mercer"
                  className="mt-1 w-full rounded border border-[#34414C] bg-[#101418] px-3 py-2 text-sm text-[#F3F6F8] focus:border-[#00D5FF] focus:outline-none"
                />
              </div>
            )}

            <div>
              <label htmlFor="login-email" className="block text-xs font-medium text-[#9BAAB6]">
                Work Email
              </label>
              <input
                id="login-email"
                type="email"
                autoComplete="email"
                aria-invalid={Boolean(errors.email)}
                aria-describedby={errors.email ? 'login-email-error' : undefined}
                {...register('email')}
                placeholder="admin@forgesphere.local"
                className="mt-1 w-full rounded border border-[#34414C] bg-[#101418] px-3 py-2 text-sm text-[#F3F6F8] focus:border-[#00D5FF] focus:outline-none"
              />
              {errors.email && (
                <p id="login-email-error" role="alert" className="mt-1 text-xs text-[#F04438]">
                  {errors.email.message}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="login-password" className="block text-xs font-medium text-[#9BAAB6]">
                Password
              </label>
              <input
                id="login-password"
                type="password"
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                aria-invalid={Boolean(errors.password)}
                aria-describedby={errors.password ? 'login-password-error' : undefined}
                {...register('password')}
                placeholder="••••••••••••"
                className="mt-1 w-full rounded border border-[#34414C] bg-[#101418] px-3 py-2 text-sm text-[#F3F6F8] focus:border-[#00D5FF] focus:outline-none"
              />
              {errors.password && (
                <p id="login-password-error" role="alert" className="mt-1 text-xs text-[#F04438]">
                  {errors.password.message}
                </p>
              )}
            </div>

            {error && (
              <div
                role="alert"
                className="rounded border border-[#F04438]/40 bg-[#F04438]/10 px-3 py-2 text-xs text-[#F04438]"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={isLoading}
              className="w-full rounded-md bg-[#00D5FF] py-2.5 text-sm font-semibold text-[#101418] transition hover:bg-[#00A9CC] disabled:opacity-50"
            >
              {isLoading
                ? 'Authenticating...'
                : mode === 'login'
                ? 'Access Control Room'
                : 'Create Analyst Account'}
            </button>
          </form>
        </div>
      </div>
    </main>
  );
};
