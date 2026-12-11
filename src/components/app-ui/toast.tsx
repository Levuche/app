'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { cn } from '@levuche/kit';
import { CheckIcon, CloseIcon } from '../app-icons';
import { IconButton } from '../icon-button';
import { ErrorIcon } from './field';
import {
  addToast,
  dropToast,
  toastLife,
  type Toast,
  type ToastAction,
  type ToastTone,
} from '@/lib/toasts';

type Show = (
  text: string,
  options?: { tone?: ToastTone; detail?: string; action?: ToastAction }
) => number;

type ToastApi = { show: Show; dismiss: (id: number) => void };

const ToastContext = createContext<ToastApi | null>(null);

// Outside the provider (a test, a page outside the app) a toast is a
// no-op rather than a crash: what it says is never the only place.
const quiet: ToastApi = { show: () => 0, dismiss: () => {} };

/** `const toast = useToast(); toast.show('Page saved')`. */
export function useToast() {
  return useContext(ToastContext) ?? quiet;
}

/**
 * The app's toasts (app#841): one polite live region, at the bottom right
 * of a larger screen and just above the tab bar on a phone. The rules
 * (how long, how many) are in src/lib/toasts.ts.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [list, setList] = useState<Toast[]>([]);
  const next = useRef(1);
  const dismiss = useCallback(
    (id: number) => setList((now) => dropToast(now, id)),
    []
  );
  const show = useCallback<Show>((text, options) => {
    const id = next.current++;
    setList((now) =>
      addToast(now, {
        id,
        text,
        tone: options?.tone ?? 'ok',
        detail: options?.detail,
        action: options?.action,
      })
    );
    return id;
  }, []);
  const api = useMemo(() => ({ show, dismiss }), [show, dismiss]);
  return (
    <ToastContext.Provider value={api}>
      {children}
      <section
        aria-label="Notifications"
        data-toasts
        className="pointer-events-none fixed inset-x-3 bottom-[calc(var(--shell-tabbar-h,0px)+0.75rem)] z-(--lv-z-toast) flex flex-col items-stretch gap-2 sm:inset-x-auto sm:end-5 sm:bottom-5 sm:w-90"
      >
        <div role="status" aria-live="polite" className="contents">
          {list.map((toast) => (
            <ToastCard
              key={toast.id}
              toast={toast}
              onClose={() => dismiss(toast.id)}
            />
          ))}
        </div>
      </section>
    </ToastContext.Provider>
  );
}

function ToastCard({ toast, onClose }: { toast: Toast; onClose: () => void }) {
  const [held, setHeld] = useState(false);
  const life = toastLife(toast.tone);
  useEffect(() => {
    if (life === null || held) return;
    const timer = window.setTimeout(onClose, life);
    return () => window.clearTimeout(timer);
  }, [life, held, onClose]);
  return (
    <div
      data-toast={toast.tone}
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setHeld(false);
      }}
      className={cn(
        'font-app text-app-body bg-lv-tooltip text-lv-on-tooltip shadow-app-lg rounded-app-md pointer-events-auto flex items-start gap-2.5 py-2.5 ps-3.5 pe-1.5',
        'ease-app-out transition-[opacity,translate] duration-(--lv-duration-base) starting:translate-y-2 starting:opacity-0 motion-reduce:starting:translate-y-0'
      )}
    >
      <span
        className={cn(
          'mt-0.5 flex shrink-0',
          toast.tone === 'err' ? 'text-lv-tooltip-err' : 'text-lv-tooltip-ok'
        )}
      >
        {toast.tone === 'err' ? (
          <ErrorIcon />
        ) : toast.tone === 'ok' ? (
          <CheckIcon size={16} />
        ) : toast.tone === 'busy' ? (
          <span
            aria-hidden
            className="border-lv-on-tooltip/30 border-t-lv-on-tooltip size-4 animate-spin rounded-full border-2 motion-reduce:[animation-duration:1.4s]"
          />
        ) : null}
      </span>
      <div className="min-w-0 flex-1 py-0.5">
        <p className="m-0">
          {toast.tone === 'err' ? (
            <span className="sr-only">Error: </span>
          ) : null}
          {toast.text}
        </p>
        {toast.detail ? (
          <p className="text-app-small m-0 opacity-80">{toast.detail}</p>
        ) : null}
      </div>
      {toast.action ? (
        <button
          type="button"
          onClick={() => {
            toast.action?.run();
            onClose();
          }}
          className="text-lv-on-tooltip text-app-label h-app-control-sm rounded-app-sm hover:bg-lv-on-tooltip/10 focus-visible:outline-lv-on-tooltip shrink-0 self-center px-2 font-semibold focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          {toast.action.label}
        </button>
      ) : null}
      <IconButton
        label="Close"
        align="end"
        onClick={onClose}
        icon={<CloseIcon />}
        className="text-lv-on-tooltip hover:bg-lv-on-tooltip/10 focus-visible:outline-lv-on-tooltip -my-1"
      />
    </div>
  );
}
