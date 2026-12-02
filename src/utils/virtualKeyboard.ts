// Observe l'ouverture du clavier virtuel sur cellulaire / tablette afin de compacter l'en-tête
// et masquer les barres secondaires (attribut CSS `data-keyboard-open="true"` sur `<html>`).

const NON_TEXT_INPUT_TYPES = new Set([
  'checkbox',
  'radio',
  'button',
  'submit',
  'reset',
  'file',
  'range',
  'color',
  'hidden',
  'image'
]);

function isTextEditableElement(el: EventTarget | Element | null): el is HTMLElement {
  if (!(el instanceof HTMLElement)) return false;
  if (el.tagName === 'TEXTAREA') {
    const ta = el as HTMLTextAreaElement;
    return !ta.disabled && !ta.readOnly;
  }
  if (el.tagName === 'INPUT') {
    const input = el as HTMLInputElement;
    if (input.disabled || input.readOnly) return false;
    return !NON_TEXT_INPUT_TYPES.has((input.type || 'text').toLowerCase());
  }
  return el.isContentEditable;
}

const COMPACT_HEIGHT_PX = 520;
const SHRINK_THRESHOLD_PX = 100;

function getViewportWidth(): number {
  if (typeof window === 'undefined') return 0;
  return window.visualViewport?.width ?? window.innerWidth;
}

function getViewportHeight(): number {
  if (typeof window === 'undefined') return 0;
  return window.visualViewport?.height ?? window.innerHeight;
}

export function initVirtualKeyboardObserver(): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return () => {};

  const root = document.documentElement;
  let lastWidth = getViewportWidth();
  let baselineHeight = getViewportHeight();
  let blurTimer: number | null = null;

  const setOpen = (open: boolean) => {
    if (open) {
      root.dataset.keyboardOpen = 'true';
    } else {
      delete root.dataset.keyboardOpen;
    }
  };

  const recenterActive = (target?: HTMLElement | null) => {
    const el = target ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    if (!el || !isTextEditableElement(el)) return;
    requestAnimationFrame(() => {
      try {
        el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      } catch {
        // Ignorer si détaché
      }
    });
  };

  const syncKeyboardState = (target?: HTMLElement | null) => {
    const currentWidth = getViewportWidth();
    const currentHeight = getViewportHeight();

    if (Math.abs(currentWidth - lastWidth) > 50) {
      lastWidth = currentWidth;
      baselineHeight = currentHeight;
    } else if (currentHeight > baselineHeight) {
      baselineHeight = currentHeight;
    }

    const active = target ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    const focused = isTextEditableElement(active);
    const shrunk = baselineHeight - currentHeight > SHRINK_THRESHOLD_PX;
    const compact = currentHeight <= COMPACT_HEIGHT_PX;
    const open = focused && (shrunk || compact);

    setOpen(open);
    if (open) {
      recenterActive(active);
    }
  };

  const handleFocusIn = (e: FocusEvent) => {
    if (blurTimer !== null) {
      window.clearTimeout(blurTimer);
      blurTimer = null;
    }
    if (!isTextEditableElement(e.target)) return;
    syncKeyboardState(e.target);
  };

  const handleFocusOut = () => {
    if (blurTimer !== null) window.clearTimeout(blurTimer);
    blurTimer = window.setTimeout(() => {
      blurTimer = null;
      syncKeyboardState();
    }, 80);
  };

  const handleViewportResize = () => {
    syncKeyboardState();
  };

  document.addEventListener('focusin', handleFocusIn);
  document.addEventListener('focusout', handleFocusOut);
  window.visualViewport?.addEventListener('resize', handleViewportResize);
  window.addEventListener('resize', handleViewportResize);

  return () => {
    if (blurTimer !== null) window.clearTimeout(blurTimer);
    document.removeEventListener('focusin', handleFocusIn);
    document.removeEventListener('focusout', handleFocusOut);
    window.visualViewport?.removeEventListener('resize', handleViewportResize);
    window.removeEventListener('resize', handleViewportResize);
    delete root.dataset.keyboardOpen;
  };
}
