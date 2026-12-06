import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from 'react';
import { Link, type LinkProps } from 'react-router';
import { Icon, type IconName } from './Icon';
import s from './Button.module.css';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
type Size = 'sm' | 'md' | 'lg';

interface CommonProps {
  variant?: Variant;
  size?: Size;
  icon?: IconName;
  iconRight?: IconName;
  block?: boolean;
  children?: ReactNode;
}

function classes({ variant = 'secondary', size = 'md', block, iconOnly }: CommonProps & { iconOnly?: boolean }, extra?: string) {
  return [s.button, s[variant], size !== 'md' && s[size], block && s.block, iconOnly && s.iconOnly, extra]
    .filter(Boolean)
    .join(' ');
}

const iconSize = (size: Size = 'md') => (size === 'sm' ? 16 : size === 'lg' ? 20 : 18);

export function Button({
  variant,
  size,
  icon,
  iconRight,
  block,
  loading,
  children,
  className,
  type = 'button',
  disabled,
  ...rest
}: CommonProps & { loading?: boolean } & ButtonHTMLAttributes<HTMLButtonElement>) {
  const iconOnly = !children && !!icon;
  return (
    <button
      type={type}
      className={classes({ variant, size, block, iconOnly }, className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading ? <span className={s.spinner} aria-hidden="true" /> : icon && <Icon name={icon} size={iconSize(size)} />}
      {children}
      {iconRight && !loading && <Icon name={iconRight} size={iconSize(size)} />}
    </button>
  );
}

export function ButtonLink({ variant, size, icon, iconRight, block, children, className, ...rest }: CommonProps & LinkProps) {
  return (
    <Link className={classes({ variant, size, block, iconOnly: !children && !!icon }, className)} {...rest}>
      {icon && <Icon name={icon} size={iconSize(size)} />}
      {children}
      {iconRight && <Icon name={iconRight} size={iconSize(size)} />}
    </Link>
  );
}

/** Enlace externo (`mailto:`, otra web) con aspecto de botón. */
export function ButtonAnchor({ variant, size, icon, iconRight, block, children, className, ...rest }: CommonProps & AnchorHTMLAttributes<HTMLAnchorElement>) {
  return (
    <a className={classes({ variant, size, block, iconOnly: !children && !!icon }, className)} {...rest}>
      {icon && <Icon name={icon} size={iconSize(size)} />}
      {children}
      {iconRight && <Icon name={iconRight} size={iconSize(size)} />}
    </a>
  );
}
