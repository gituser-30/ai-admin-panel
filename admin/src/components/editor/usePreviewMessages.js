import { useEffect, useRef } from 'react';

/**
 * Listens to the click-to-edit messages sent by the page preview.
 * Only messages from the preview frame itself, on the expected origin, are accepted.
 * Message names (AICMS_*) are shared with the server's preview script and must not change.
 */
export function usePreviewMessages(iframeRef, previewUrl, handlers) {
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  useEffect(() => {
    if (!previewUrl) return undefined;
    let expectedOrigin;
    try {
      expectedOrigin = new URL(previewUrl, window.location.href).origin;
    } catch {
      return undefined;
    }
    const onMessage = (e) => {
      const frame = iframeRef.current?.contentWindow;
      if (!frame || e.source !== frame) return;
      if (e.origin !== expectedOrigin) return;
      const data = e.data;
      if (!data || typeof data !== 'object' || typeof data.type !== 'string') return;
      const h = handlersRef.current;
      if (data.type === 'AICMS_SELECT_ELEMENT' && data.blockId) {
        h.onSelectElement?.({ blockId: data.blockId, elementPath: data.elementPath, info: data.info });
      } else if ((data.type === 'AICMS_INLINE_TEXT' || data.type === 'AICMS_INLINE_TEXT_SAVE') && data.blockId) {
        h.onInlineText?.({ blockId: data.blockId, elementPath: data.elementPath, text: data.text });
      } else if (data.type === 'AICMS_SELECT_BLOCK' && data.blockId) {
        h.onSelectBlock?.(data.blockId);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [iframeRef, previewUrl]);
}
