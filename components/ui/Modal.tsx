import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useLiquidGlassDynamics } from '../../src/hooks/useLiquidGlassDynamics';

let openModalCount = 0;

interface ModalProps {
    isOpen: boolean;
    onClose: () => void;
    title: string;
    children: React.ReactNode;
    footer?: React.ReactNode;
    maxWidth?: 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '3xl' | '4xl' | '5xl';
    /** Stacking level: 1 = standard modal (z-[100]), 2 = nested alert/dialog over another modal (z-[120]) */
    level?: 1 | 2;
    /** Visual variant: 'default' = solid surface (forms/data/KPIs), 'confirm' = chrome glass for pure confirmations */
    variant?: 'default' | 'confirm';
}

const Modal: React.FC<ModalProps> = ({
    isOpen,
    onClose,
    title,
    children,
    footer,
    maxWidth = 'md',
    level = 1,
    variant = 'default'
}) => {
    const modalCardRef = useRef<HTMLDivElement>(null);
    const onCloseRef = useRef(onClose);
    onCloseRef.current = onClose;
    const isConfirmVariant = variant === 'confirm';

    useLiquidGlassDynamics(modalCardRef, {
        enabled: isOpen && isConfirmVariant,
    });

    useEffect(() => {
        if (!isOpen) return;

        openModalCount += 1;
        document.body.classList.add('modal-open');

        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                if (level === 2) {
                    e.stopImmediatePropagation();
                }
                onCloseRef.current();
            }
        };
        document.addEventListener('keydown', handleKeyDown, level === 2);

        return () => {
            openModalCount = Math.max(0, openModalCount - 1);
            if (openModalCount === 0) {
                document.body.classList.remove('modal-open');
            }
            document.removeEventListener('keydown', handleKeyDown, level === 2);
        };
    }, [isOpen, level]);

    if (!isOpen) return null;

    const maxWidthClasses = {
        sm: 'max-w-sm',
        md: 'max-w-md',
        lg: 'max-w-lg',
        xl: 'max-w-xl',
        '2xl': 'max-w-2xl',
        '3xl': 'max-w-3xl',
        '4xl': 'max-w-4xl',
        '5xl': 'max-w-5xl',
    };

    const zIndexClass = level === 2 ? 'z-[120]' : 'z-[100]';

    const modalContent = (
        <div className={`fixed inset-0 ${zIndexClass} flex ${isConfirmVariant ? 'items-center' : 'items-start'} justify-center overflow-y-auto p-4 py-6 sm:p-6 sm:py-8 animate-fade-in pointer-events-auto`}>
            {/* Backdrop */}
            <div
                className={`absolute inset-0 z-0 ${
                    isConfirmVariant ? 'bg-night/60 backdrop-blur-[4px]' : 'bg-slate-900/60 backdrop-blur-sm'
                }`}
                onClick={onClose}
            ></div>

            {/* Modal Card — z-10 so it sits above the backdrop */}
            <div
                ref={modalCardRef}
                role="dialog"
                aria-modal="true"
                aria-labelledby="modal-title"
                className={`w-full ${maxWidthClasses[maxWidth]} rounded-2xl overflow-hidden flex flex-col max-h-[90vh] sm:max-h-[85vh] relative z-10 ${
                    isConfirmVariant
                        ? 'smg-chrome-glass-modal smg-liquid-modal-enter'
                        : 'bg-white dark:bg-card-dark shadow-2xl border border-slate-200 dark:border-border-dark transition-all'
                }`}
            >
                <header className={`relative z-[3] px-6 py-4 border-b flex justify-between items-center shrink-0 ${
                    isConfirmVariant
                        ? 'smg-chrome-glass-modal-band'
                        : 'border-slate-200 dark:border-border-dark bg-slate-50/50 dark:bg-white/5'
                }`}>
                    <h3 id="modal-title" className={`text-base font-bold ${isConfirmVariant ? 'text-ink' : 'text-slate-900 dark:text-white'}`}>{title}</h3>
                    <button
                        onClick={onClose}
                        aria-label="Fechar modal"
                        className={`p-2 rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${
                            isConfirmVariant
                                ? 'text-ink/80 hover:text-ink hover:bg-ink/10 smg-liquid-interactive'
                                : 'text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/50 dark:hover:bg-white/10'
                        }`}
                    >
                        <span className="material-symbols-outlined">close</span>
                    </button>
                </header>

                <div className="relative z-[3] p-6 overflow-y-auto custom-scrollbar flex-1 min-h-0">
                    {children}
                </div>

                {footer && (
                    <footer className={`relative z-[3] px-6 py-4 border-t flex items-center justify-end gap-3 shrink-0 ${
                        isConfirmVariant
                            ? 'smg-chrome-glass-modal-band'
                            : 'border-slate-200 dark:border-border-dark bg-slate-50/50 dark:bg-white/5'
                    }`}>
                        {footer}
                    </footer>
                )}
            </div>
        </div>
    );

    return createPortal(modalContent, document.body);
};

export default Modal;
