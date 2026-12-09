/**
 * Web versions of Alert.alert, Alert.prompt and ActionSheetIOS.showActionSheetWithOptions,
 * drawn as iOS-style sheets (React Native Web's Alert does nothing and has no action sheet).
 */
import type { AlertButton, AlertOptions, ActionSheetIOSOptions } from 'react-native';
import { colors } from '@life/ui';

const FONT = "'IBMPlexSans_400Regular', -apple-system, system-ui, sans-serif";
const FONT_MEDIUM = "'IBMPlexSans_500Medium', -apple-system, system-ui, sans-serif";
const FONT_BOLD = "'IBMPlexSans_600SemiBold', -apple-system, system-ui, sans-serif";

function palette() {
  const dark = typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  return dark ? colors.dark : colors.light;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, style: Partial<CSSStyleDeclaration>, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  Object.assign(node.style, style);
  if (text != null) node.textContent = text;
  return node;
}

/** A dimmed full-screen layer; resolves `close` to remove it. */
function overlay(align: 'center' | 'end', onBackdrop?: () => void) {
  const root = el('div', {
    position: 'fixed',
    inset: '0',
    zIndex: '10000',
    background: 'rgba(0,0,0,0.32)',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: align === 'center' ? 'center' : 'flex-end',
    padding: align === 'center' ? '24px' : '0 8px calc(8px + env(safe-area-inset-bottom))',
    boxSizing: 'border-box',
  });
  root.setAttribute('role', 'presentation');
  const close = () => {
    root.remove();
    document.removeEventListener('keydown', onKey);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && onBackdrop) {
      close();
      onBackdrop();
    }
  };
  document.addEventListener('keydown', onKey);
  root.addEventListener('click', (e) => {
    if (e.target === root && onBackdrop) {
      close();
      onBackdrop();
    }
  });
  document.body.appendChild(root);
  return { root, close };
}

function alertButton(b: AlertButton, onPress: () => void, divider: 'top' | 'left' | null) {
  const c = palette();
  const btn = el(
    'button',
    {
      flex: '1',
      minHeight: '44px',
      border: '0',
      borderTop: divider === 'top' ? `1px solid ${c.line}` : '0',
      borderLeft: divider === 'left' ? `1px solid ${c.line}` : '0',
      background: 'transparent',
      color: b.style === 'destructive' ? c.coral : c.nile,
      font: `17px/22px ${b.style === 'cancel' ? FONT_BOLD : FONT}`,
      cursor: 'pointer',
      padding: '10px 12px',
    },
    b.text ?? 'OK',
  );
  btn.type = 'button';
  btn.addEventListener('click', onPress);
  return btn;
}

function card(title: string, message?: string) {
  const c = palette();
  const box = el('div', {
    width: '270px',
    maxWidth: '100%',
    background: c.surface,
    borderRadius: '14px',
    overflow: 'hidden',
    boxShadow: '0 10px 40px rgba(0,0,0,0.25)',
    textAlign: 'center',
  });
  box.setAttribute('role', 'alertdialog');
  box.setAttribute('aria-modal', 'true');
  box.setAttribute('aria-label', title);
  const body = el('div', { padding: '18px 16px 16px', display: 'flex', flexDirection: 'column', gap: '4px' });
  body.appendChild(el('div', { font: `17px/22px ${FONT_BOLD}`, color: c.ink }, title));
  if (message) body.appendChild(el('div', { font: `13px/18px ${FONT}`, color: c.ink, whiteSpace: 'pre-line' }, message));
  box.appendChild(body);
  return { box, body };
}

function addButtons(box: HTMLElement, buttons: AlertButton[], close: () => void, value?: () => string) {
  const row = el('div', { display: 'flex', flexDirection: buttons.length > 2 ? 'column' : 'row' });
  buttons.forEach((b, i) => {
    const divider = buttons.length > 2 ? 'top' : i === 0 ? null : 'left';
    const btn = alertButton(
      b,
      () => {
        close();
        (b.onPress as ((v?: string) => void) | undefined)?.(value?.());
      },
      divider,
    );
    if (buttons.length <= 2) btn.style.borderTop = `1px solid ${palette().line}`;
    row.appendChild(btn);
  });
  box.appendChild(row);
  (row.querySelector('button:last-child') as HTMLButtonElement | null)?.focus();
}

export const Alert = {
  alert(title: string, message?: string, buttons?: AlertButton[], options?: AlertOptions) {
    if (typeof document === 'undefined') return;
    const list = buttons?.length ? buttons : [{ text: 'OK' }];
    const cancel = list.find((b) => b.style === 'cancel');
    const { root, close } = overlay('center', options?.cancelable || cancel ? () => cancel?.onPress?.() : undefined);
    const { box } = card(title, message);
    // iOS puts Cancel on the left of two buttons, last in a list of more.
    const ordered = list.length === 2 && cancel ? [cancel, ...list.filter((b) => b !== cancel)] : list;
    addButtons(box, ordered, close);
    root.appendChild(box);
  },

  prompt(
    title: string,
    message?: string,
    callbackOrButtons?: ((text: string) => void) | AlertButton[],
    type?: string,
    defaultValue?: string,
    keyboardType?: string,
  ) {
    if (typeof document === 'undefined') return;
    const c = palette();
    const buttons: AlertButton[] =
      typeof callbackOrButtons === 'function'
        ? [{ text: 'Cancel', style: 'cancel' }, { text: 'OK', onPress: callbackOrButtons as (v?: string) => void }]
        : (callbackOrButtons ?? [{ text: 'OK' }]);
    const cancel = buttons.find((b) => b.style === 'cancel');
    const { root, close } = overlay('center', () => cancel?.onPress?.());
    const { box, body } = card(title, message);
    const input = el('input', {
      marginTop: '10px',
      font: `15px/20px ${FONT}`,
      color: c.ink,
      background: c.bg,
      border: `1px solid ${c.line}`,
      borderRadius: '8px',
      padding: '8px 10px',
      outline: 'none',
      textAlign: 'left',
    });
    input.type = type === 'secure-text' ? 'password' : keyboardType === 'numeric' || keyboardType === 'decimal-pad' ? 'text' : 'text';
    if (keyboardType === 'numeric' || keyboardType === 'number-pad' || keyboardType === 'decimal-pad') input.inputMode = 'decimal';
    if (keyboardType === 'email-address') input.inputMode = 'email';
    input.value = defaultValue ?? '';
    input.setAttribute('aria-label', title);
    body.appendChild(input);
    const ok = buttons.filter((b) => b.style !== 'cancel').at(-1);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && ok) {
        close();
        (ok.onPress as ((v?: string) => void) | undefined)?.(input.value);
      }
    });
    const ordered = cancel ? [cancel, ...buttons.filter((b) => b !== cancel)] : buttons;
    addButtons(box, ordered, close, () => input.value);
    root.appendChild(box);
    setTimeout(() => {
      input.focus();
      input.select();
    }, 0);
  },
};

export const ActionSheetIOS = {
  showActionSheetWithOptions(options: ActionSheetIOSOptions, callback: (index: number) => void) {
    if (typeof document === 'undefined') return;
    const c = palette();
    const cancelIndex = options.cancelButtonIndex ?? -1;
    const destructive = new Set(
      options.destructiveButtonIndex == null ? [] : Array.isArray(options.destructiveButtonIndex) ? options.destructiveButtonIndex : [options.destructiveButtonIndex],
    );
    const { root, close } = overlay('end', () => callback(cancelIndex));
    const tint = options.tintColor && typeof options.tintColor === 'string' ? options.tintColor : c.nile;
    const group = (children: HTMLElement[]) => {
      const g = el('div', { width: '100%', maxWidth: '520px', background: c.surface, borderRadius: '14px', overflow: 'hidden', marginTop: '8px' });
      g.setAttribute('role', 'menu');
      children.forEach((ch) => g.appendChild(ch));
      return g;
    };
    const item = (label: string, i: number, bold: boolean, first: boolean) => {
      const b = el(
        'button',
        {
          display: 'block',
          width: '100%',
          minHeight: '56px',
          border: '0',
          borderTop: first ? '0' : `1px solid ${c.line}`,
          background: 'transparent',
          color: destructive.has(i) ? c.coral : tint,
          font: `19px/24px ${bold ? FONT_BOLD : FONT}`,
          cursor: 'pointer',
        },
        label,
      );
      b.type = 'button';
      b.setAttribute('role', 'menuitem');
      b.addEventListener('click', () => {
        close();
        callback(i);
      });
      return b;
    };
    const head: HTMLElement[] = [];
    if (options.title || options.message) {
      const h = el('div', { padding: '14px 16px', textAlign: 'center', display: 'flex', flexDirection: 'column', gap: '2px' });
      if (options.title) h.appendChild(el('div', { font: `13px/18px ${FONT_MEDIUM}`, color: c.inkMuted }, options.title));
      if (options.message) h.appendChild(el('div', { font: `13px/18px ${FONT}`, color: c.inkMuted }, options.message));
      head.push(h);
    }
    const main = options.options.map((label, i) => (i === cancelIndex ? null : item(label, i, false, head.length === 0 && i === (cancelIndex === 0 ? 1 : 0)))).filter((x): x is HTMLButtonElement => !!x);
    if (head.length) main.forEach((b) => (b.style.borderTop = `1px solid ${c.line}`));
    root.appendChild(group([...head, ...main]));
    if (cancelIndex >= 0) root.appendChild(group([item(options.options[cancelIndex]!, cancelIndex, true, true)]));
    (root.querySelector('button') as HTMLButtonElement | null)?.focus();
  },
};
