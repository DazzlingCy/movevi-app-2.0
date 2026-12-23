import { useEffect, useRef, type ReactNode } from 'react';
import { motion, type HTMLMotionProps } from 'motion/react';

interface ModalProps {
  children: ReactNode;
  labelId: string;
  onClose?: () => void;
  className?: string;
  backdropClassName?: string;
  sheetMotion?: Pick<HTMLMotionProps<'div'>, 'initial' | 'animate' | 'exit' | 'transition' |
    'drag' | 'dragListener' | 'dragControls' | 'dragConstraints' | 'dragElastic' | 'dragMomentum' | 'onDragEnd'>;
}

export default function Modal({ children, labelId, onClose, className = '', backdropClassName = '', sheetMotion }: ModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  const Sheet = sheetMotion ? motion.div : 'div';

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const dialog = dialogRef.current;
    const focusableSelector = 'button:not([disabled]), [href], input:not([disabled]), [tabindex]:not([tabindex="-1"])';
    const firstFocusable = dialog?.querySelector<HTMLElement>(focusableSelector);
    firstFocusable?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && onCloseRef.current) {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab' || !dialog) return;
      const focusable = [...dialog.querySelectorAll<HTMLElement>(focusableSelector)];
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      previouslyFocused?.focus({ preventScroll: true });
    };
  }, []);

  return (
    <div className={`modal-backdrop ${backdropClassName}`} onMouseDown={event => {
      if (event.target === event.currentTarget && onClose) onClose();
    }}>
      <Sheet
        {...sheetMotion}
        ref={dialogRef}
        className={`modal-sheet ${className}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelId}
      >
        {children}
      </Sheet>
    </div>
  );
}
