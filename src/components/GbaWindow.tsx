import React, { useEffect } from 'react';
import './gba.css';

export interface GbaWindowProps {
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  headerActions?: React.ReactNode;
  footer?: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
  bodyStyle?: React.CSSProperties;
}

export const GbaWindow: React.FC<GbaWindowProps> = ({
  title,
  subtitle,
  icon,
  size = 'lg',
  headerActions,
  footer,
  onClose,
  children,
  bodyStyle,
}) => {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  return (
    <div
      className="gba-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className={`gba-modal gba-modal--${size}`}>
        <header className="gba-modal__header">
          <div className="gba-modal__title-group">
            {icon ? <span className="gba-modal__icon">{icon}</span> : null}
            <div className="gba-modal__titles">
              <h2 className="gba-modal__title">{title}</h2>
              {subtitle ? <p className="gba-modal__subtitle">{subtitle}</p> : null}
            </div>
          </div>
          <div className="gba-modal__actions">
            {headerActions}
            <button
              type="button"
              className="gba-modal__close"
              onClick={onClose}
              title="Close (ESC)"
              aria-label="Close modal"
            >
              ✕
            </button>
          </div>
        </header>

        <div className="gba-modal__body" style={bodyStyle}>
          {children}
        </div>

        {footer ? <footer className="gba-modal__footer">{footer}</footer> : null}
      </div>
    </div>
  );
};

export default GbaWindow;
