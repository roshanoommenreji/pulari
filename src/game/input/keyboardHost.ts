import type { KeyLike } from './keyboardLogic';

/** A key event the source can cancel. A real `KeyboardEvent` fits. */
export interface HostKeyEvent extends KeyLike {
  preventDefault(): void;
}

type Unsubscribe = () => void;

/**
 * Where key events, blur and hidden-page events come from. Injected, so the
 * source runs in tests without a DOM.
 */
export interface KeyboardHost {
  onKeyDown(listener: (e: HostKeyEvent) => void): Unsubscribe;
  onKeyUp(listener: (e: HostKeyEvent) => void): Unsubscribe;
  /** Window blur. */
  onBlur(listener: () => void): Unsubscribe;
  /** The page became hidden. */
  onHidden(listener: () => void): Unsubscribe;
}

/** The browser host: `keydown` and `keyup` on the window, `blur`, and `visibilitychange`. */
export function createDomKeyboardHost(win: Window = window, doc: Document = document): KeyboardHost {
  const key = (type: 'keydown' | 'keyup') => (listener: (e: HostKeyEvent) => void): Unsubscribe => {
    const handler = (e: KeyboardEvent): void => listener(e);
    win.addEventListener(type, handler);
    return () => win.removeEventListener(type, handler);
  };
  return {
    onKeyDown: key('keydown'),
    onKeyUp: key('keyup'),
    onBlur(listener) {
      win.addEventListener('blur', listener);
      return () => win.removeEventListener('blur', listener);
    },
    onHidden(listener) {
      const handler = (): void => {
        if (doc.visibilityState === 'hidden') listener();
      };
      doc.addEventListener('visibilitychange', handler);
      return () => doc.removeEventListener('visibilitychange', handler);
    },
  };
}
