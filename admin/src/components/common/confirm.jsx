import { createContext, lazy, Suspense, useCallback, useContext, useRef, useState } from 'react';

// Dialog code loads the first time a dialog is needed.
const ConfirmDialog = lazy(() => import('./ConfirmDialog').then((m) => ({ default: m.ConfirmDialog })));
const PromptDialog = lazy(() => import('./PromptDialog').then((m) => ({ default: m.PromptDialog })));

const ConfirmContext = createContext(null);

/**
 * App-wide promise dialogs. Mount <ConfirmProvider> once (done in App.jsx).
 *   const confirm = useConfirm();
 *   if (!(await confirm({ title, description, confirmLabel, destructive: true }))) return;
 *   const prompt = usePrompt();
 *   const note = await prompt({ title, label });   // null when cancelled
 */
export function ConfirmProvider({ children }) {
  const [confirmState, setConfirmState] = useState(null);
  const [promptState, setPromptState] = useState(null);
  const confirmResolver = useRef(null);
  const promptResolver = useRef(null);

  const confirm = useCallback(
    (options = {}) =>
      new Promise((resolve) => {
        confirmResolver.current = resolve;
        setConfirmState(typeof options === 'string' ? { description: options } : options);
      }),
    []
  );
  const prompt = useCallback(
    (options = {}) =>
      new Promise((resolve) => {
        promptResolver.current = resolve;
        setPromptState(options);
      }),
    []
  );

  const settleConfirm = (result) => {
    confirmResolver.current?.(result);
    confirmResolver.current = null;
    setConfirmState(null);
  };
  const settlePrompt = (result) => {
    promptResolver.current?.(result);
    promptResolver.current = null;
    setPromptState(null);
  };

  return (
    <ConfirmContext.Provider value={{ confirm, prompt }}>
      {children}
      <Suspense fallback={null}>
        {confirmState && (
          <ConfirmDialog
            {...confirmState}
            open
            onOpenChange={(o) => { if (!o) settleConfirm(false); }}
            onConfirm={() => settleConfirm(true)}
            onCancel={() => settleConfirm(false)}
          />
        )}
        {promptState && (
          <PromptDialog
            {...promptState}
            open
            onSubmit={(v) => settlePrompt(v)}
            onCancel={() => settlePrompt(null)}
          />
        )}
      </Suspense>
    </ConfirmContext.Provider>
  );
}

export function useConfirm() {
  const ctx = useContext(ConfirmContext);
  if (!ctx) throw new Error('useConfirm needs <ConfirmProvider>');
  return ctx.confirm;
}

export function usePrompt() {
  const ctx = useContext(ConfirmContext);
  if (!ctx) throw new Error('usePrompt needs <ConfirmProvider>');
  return ctx.prompt;
}
