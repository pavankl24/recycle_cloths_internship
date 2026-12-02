import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Link, type LinkProps } from 'react-router';
import { cx } from './cx';

export type ButtonVariant = 'primary' | 'secondary' | 'accent' | 'ghost' | 'danger' | 'quiet';
export type ButtonSize = 'sm' | 'md' | 'lg';

const variants: Record<ButtonVariant, string> = {
  primary:
    'bg-forest-700 text-white shadow-soft hover:bg-forest-800 active:bg-forest-900 disabled:bg-ink-500/40 disabled:shadow-none',
  secondary:
    'bg-cream-50 text-forest-800 ring-1 ring-inset ring-forest-700/30 hover:bg-forest-50 hover:ring-forest-700/50 disabled:opacity-60',
  accent:
    'bg-terracotta-600 text-white shadow-soft hover:bg-terracotta-700 disabled:bg-ink-500/40 disabled:shadow-none',
  ghost: 'text-forest-800 hover:bg-forest-50 disabled:opacity-50',
  quiet: 'text-ink-700 hover:bg-cream-200 hover:text-ink-900 disabled:opacity-50',
  danger: 'bg-danger-600 text-white shadow-soft hover:bg-danger-700 disabled:bg-ink-500/40',
};

// Every size keeps a ≥44px touch target.
const sizes: Record<ButtonSize, string> = {
  sm: 'min-h-11 px-3.5 text-base gap-1.5',
  md: 'min-h-12 px-5 text-base gap-2',
  lg: 'min-h-14 px-7 text-lg gap-2.5',
};

export const buttonClass = (variant: ButtonVariant = 'primary', size: ButtonSize = 'md', extra?: string) =>
  cx(
    'inline-flex select-none items-center justify-center whitespace-nowrap rounded-xl font-semibold',
    'transition-[background-color,box-shadow,color,transform] duration-200 ease-out active:scale-[0.98]',
    'disabled:cursor-not-allowed disabled:active:scale-100',
    variants[variant],
    sizes[size],
    extra,
  );

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  /** Icon shown before the label. */
  icon?: ReactNode;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', loading = false, icon, className, children, type = 'button', ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      {...props}
      disabled={props.disabled || loading}
      aria-busy={loading || undefined}
      className={buttonClass(variant, size, className)}
    >
      {loading ? (
        <span className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden />
      ) : (
        icon
      )}
      {children}
    </button>
  );
});

export function ButtonLink({
  variant = 'primary',
  size = 'md',
  icon,
  className,
  children,
  ...props
}: LinkProps & { variant?: ButtonVariant; size?: ButtonSize; icon?: ReactNode }) {
  return (
    <Link {...props} className={buttonClass(variant, size, className)}>
      {icon}
      {children}
    </Link>
  );
}
