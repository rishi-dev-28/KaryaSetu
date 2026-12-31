import React, { useEffect } from 'react';
import { X, AlertCircle, CheckCircle2, Loader2, Moon, Sun } from 'lucide-react';
import { getInitials } from '../lib/format';
import type { ThemeMode } from '../lib/theme';

export function ThemeToggle({
  theme,
  onToggle,
  compact = false,
}: {
  theme: ThemeMode;
  onToggle: () => void;
  compact?: boolean;
}) {
  const isDark = theme === 'dark';
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      className={`inline-flex items-center gap-2 rounded-lg border border-[#E2E8F0] dark:border-[#334155] bg-white dark:bg-[#1E293B] text-[#334155] dark:text-[#E2E8F0] hover:bg-[#F1F5F9] dark:hover:bg-[#334155]/70 transition-colors whitespace-nowrap shrink-0 ${
        compact ? 'p-2' : 'px-3 py-1.5 text-xs font-medium min-h-[34px]'
      }`}
    >
      {isDark ? <Sun className="h-3.5 w-3.5 text-[#FBBF24]" /> : <Moon className="h-3.5 w-3.5" />}
      {!compact && <span>{isDark ? 'Light mode' : 'Dark mode'}</span>}
    </button>
  );
}

export function Button({
  variant = 'primary',
  size = 'md',
  className = '',
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  size?: 'sm' | 'md';
}) {
  const base =
    'inline-flex items-center justify-center gap-2 font-medium rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 disabled:opacity-50 disabled:cursor-not-allowed';
  const sizes = {
    sm: 'px-3 py-1.5 text-xs min-h-[34px]',
    md: 'px-4 py-2 text-sm min-h-[40px]',
  };
  const variants = {
    primary:
      'bg-[#0F766E] text-white hover:bg-[#0D645D] dark:bg-[#14B8A6] dark:text-[#042F2E] dark:hover:bg-[#2DD4BF] border border-transparent',
    secondary:
      'bg-white dark:bg-[#1E293B] text-[#0F172A] dark:text-[#F1F5F9] border border-[#CBD5E1] dark:border-[#334155] hover:bg-[#F8FAFC] dark:hover:bg-[#334155]/60',
    danger:
      'bg-white dark:bg-[#1E293B] text-[#B91C1C] dark:text-[#F87171] border border-[#FECACA] dark:border-[#7F1D1D] hover:bg-[#FEF2F2] dark:hover:bg-[#450A0A]/50',
    ghost:
      'bg-transparent text-[#334155] dark:text-[#CBD5E1] hover:bg-[#F1F5F9] dark:hover:bg-[#1E293B] border border-transparent',
  };

  return (
    <button className={`${base} ${sizes[size]} ${variants[variant]} ${className}`} {...props}>
      {children}
    </button>
  );
}

export function FieldLabel({
  htmlFor,
  children,
  required,
}: {
  htmlFor?: string;
  children: React.ReactNode;
  required?: boolean;
}) {
  return (
    <label
      htmlFor={htmlFor}
      className="block text-xs font-medium text-[#334155] dark:text-[#CBD5E1] mb-1.5"
    >
      {children}
      {required && <span className="text-[#B91C1C] dark:text-[#F87171] ml-0.5">*</span>}
    </label>
  );
}

export function Input({ className = '', ...props }: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={`w-full rounded-lg border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0F172A] px-3 py-2 text-sm text-[#0F172A] dark:text-[#F1F5F9] placeholder:text-[#94A3B8] dark:placeholder:text-[#64748B] focus:border-[#0F766E] dark:focus:border-[#2DD4BF] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/15 dark:focus:ring-[#2DD4BF]/20 disabled:bg-[#F1F5F9] dark:disabled:bg-[#1E293B] disabled:text-[#64748B] ${className}`}
      {...props}
    />
  );
}

export function Textarea({
  className = '',
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={`w-full rounded-lg border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0F172A] px-3 py-2 text-sm text-[#0F172A] dark:text-[#F1F5F9] placeholder:text-[#94A3B8] dark:placeholder:text-[#64748B] focus:border-[#0F766E] dark:focus:border-[#2DD4BF] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/15 dark:focus:ring-[#2DD4BF]/20 disabled:bg-[#F1F5F9] dark:disabled:bg-[#1E293B] disabled:text-[#64748B] ${className}`}
      {...props}
    />
  );
}

export function Select({ className = '', ...props }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={`w-full rounded-lg border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0F172A] px-3 py-2 text-sm text-[#0F172A] dark:text-[#F1F5F9] focus:border-[#0F766E] dark:focus:border-[#2DD4BF] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/15 dark:focus:ring-[#2DD4BF]/20 disabled:bg-[#F1F5F9] dark:disabled:bg-[#1E293B] disabled:text-[#64748B] ${className}`}
      {...props}
    />
  );
}

export function Modal({
  open,
  title,
  subtitle,
  onClose,
  maxWidth = 'max-w-xl',
  children,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  maxWidth?: string;
  children: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/45 dark:bg-black/65 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`w-full ${maxWidth} rounded-xl bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-[#1F2937] shadow-sm my-auto overflow-hidden`}
      >
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-[#E2E8F0] dark:border-[#1F2937]">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{title}</h2>
            {subtitle && (
              <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-0.5">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="rounded-lg p-1.5 text-[#64748B] dark:text-[#94A3B8] hover:bg-[#F1F5F9] dark:hover:bg-[#1E293B] hover:text-[#0F172A] dark:hover:text-[#F8FAFC] transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="px-6 py-5 max-h-[calc(100vh-180px)] overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Delete',
  busy = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Modal open={open} title={title} onClose={onCancel} maxWidth="max-w-md">
      <p className="text-sm text-[#334155] dark:text-[#CBD5E1] leading-relaxed">{message}</p>
      <div className="flex items-center justify-end gap-2 mt-6">
        <Button variant="secondary" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
        <Button variant="danger" onClick={onConfirm} disabled={busy}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}
          {confirmLabel}
        </Button>
      </div>
    </Modal>
  );
}

export function ErrorBanner({
  message,
  onDismiss,
}: {
  message: string | null;
  onDismiss?: () => void;
}) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className="flex items-start gap-2.5 rounded-lg border border-[#FECACA] dark:border-[#7F1D1D] bg-[#FEF2F2] dark:bg-[#450A0A]/40 px-4 py-3 text-sm text-[#991B1B] dark:text-[#FCA5A5]"
    >
      <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-[#B91C1C] dark:text-[#F87171]" />
      <span className="flex-1">{message}</span>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss error"
          className="text-[#B91C1C] dark:text-[#F87171] hover:opacity-80"
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

export function SuccessBanner({
  message,
  onDismiss,
}: {
  message: string | null;
  onDismiss?: () => void;
}) {
  if (!message) return null;
  return (
    <div
      role="status"
      className="flex items-start gap-2.5 rounded-lg border border-[#BBF7D0] dark:border-[#166534] bg-[#F0FDF4] dark:bg-[#052E16]/50 px-4 py-3 text-sm text-[#166534] dark:text-[#86EFAC]"
    >
      <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-[#15803D] dark:text-[#4ADE80]" />
      <span className="flex-1">{message}</span>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notice"
          className="text-[#15803D] dark:text-[#4ADE80] hover:opacity-80"
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="rounded-xl border border-dashed border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#111827] px-6 py-12 text-center">
      <h3 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{title}</h3>
      <p className="text-sm text-[#64748B] dark:text-[#94A3B8] mt-1.5 max-w-md mx-auto">
        {description}
      </p>
      {action && <div className="mt-5 flex justify-center">{action}</div>}
    </div>
  );
}

export function LoadingState({ label = 'Loading...' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2.5 py-16 text-sm text-[#64748B] dark:text-[#94A3B8]">
      <Loader2 className="h-4 w-4 animate-spin text-[#0F766E] dark:text-[#2DD4BF]" />
      <span>{label}</span>
    </div>
  );
}

export function Avatar({
  name,
  src,
  size = 'sm',
}: {
  name: string;
  src?: string | null;
  size?: 'xs' | 'sm' | 'md' | 'lg';
}) {
  const sizes = {
    xs: 'h-6 w-6 text-[10px]',
    sm: 'h-8 w-8 text-xs',
    md: 'h-10 w-10 text-sm',
    lg: 'h-16 w-16 text-lg',
  };
  if (src) {
    return (
      <img
        src={src}
        alt={name}
        referrerPolicy="no-referrer"
        className={`${sizes[size]} rounded-full object-cover border border-[#E2E8F0] dark:border-[#334155] shrink-0 bg-[#F1F5F9] dark:bg-[#1E293B]`}
      />
    );
  }
  return (
    <span
      aria-label={name}
      className={`${sizes[size]} inline-flex items-center justify-center rounded-full bg-[#F0FDFA] dark:bg-[#134E4A]/50 text-[#0F766E] dark:text-[#5EEAD4] border border-[#CCFBF1] dark:border-[#115E59] font-semibold shrink-0`}
    >
      {getInitials(name)}
    </span>
  );
}

export function getStatusColorClass(status: string): string {
  switch (status) {
    case 'Completed':
    case 'Resolved':
      return 'text-[#15803D] dark:text-[#4ADE80]';
    case 'In Progress':
    case 'Under Review':
    case 'On Hold':
      return 'text-[#B45309] dark:text-[#FBBF24]';
    case 'Overdue':
      return 'text-[#B91C1C] dark:text-[#F87171]';
    case 'Active':
    case 'Planning':
    case 'Submitted':
      return 'text-[#0369A1] dark:text-[#38BDF8]';
    default:
      return 'text-[#475569] dark:text-[#94A3B8]';
  }
}

export function getPriorityColorClass(priority: string): string {
  switch (priority) {
    case 'Urgent':
      return 'text-[#B91C1C] dark:text-[#F87171] font-medium';
    case 'High':
      return 'text-[#B45309] dark:text-[#FBBF24] font-medium';
    case 'Medium':
      return 'text-[#334155] dark:text-[#CBD5E1]';
    case 'Low':
      return 'text-[#64748B] dark:text-[#94A3B8]';
    default:
      return 'text-[#475569] dark:text-[#94A3B8]';
  }
}

export function Footer({ onOpenAdmin }: { onOpenAdmin?: () => void }) {
  return (
    <footer className="mt-auto border-t border-[#E2E8F0] dark:border-[#1E293B] py-6 px-6">
      <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#64748B] dark:text-[#94A3B8]">
        <p>Made with love from Rishi Raj Tiwari</p>
        {onOpenAdmin && (
          <button
            type="button"
            onClick={onOpenAdmin}
            className="hover:text-[#0F766E] dark:hover:text-[#2DD4BF] transition-colors whitespace-nowrap"
          >
            Admin login
          </button>
        )}
      </div>
    </footer>
  );
}
