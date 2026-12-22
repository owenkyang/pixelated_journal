import React from 'react';
import './gba.css';

export type PixelButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost';
export type PixelButtonSize = 'sm' | 'md' | 'lg';

export interface PixelButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: PixelButtonVariant;
  size?: PixelButtonSize;
  active?: boolean;
  icon?: React.ReactNode;
}

export const PixelButton: React.FC<PixelButtonProps> = ({
  variant = 'secondary',
  size = 'md',
  active = false,
  icon,
  children,
  className = '',
  type = 'button',
  ...rest
}) => {
  const classes = [
    'pixel-btn',
    `pixel-btn--${variant}`,
    `pixel-btn--${size}`,
    active ? 'pixel-btn--active' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <button
      type={type}
      className={classes}
      aria-pressed={active ? true : undefined}
      {...rest}
    >
      {icon ? <span aria-hidden="true">{icon}</span> : null}
      {children}
    </button>
  );
};

export default PixelButton;
