// Capturing the user's selection as a PageTarget, right after the context-menu click (the content
// script is injected then). Only editable places can be replaced: input/textarea fields and
// contenteditable editors. Regular page text is shown in the result window with Copy — the page is
// never rewritten there. Passwords are never read.
import {M} from '../core/strings';
import {EditableTarget} from './editabletarget';
import {FieldEl, FieldTarget} from './fieldtarget';
import {NullTarget} from './nulltarget';
import {PageTarget} from './pagetarget';

/** Input types whose selection API works. */
const TEXT_INPUT_TYPES = new Set(['text', 'search', 'url', 'tel']);

const asField = (n: unknown): FieldEl | null => {
  if (n instanceof HTMLTextAreaElement) return n;
  if (n instanceof HTMLInputElement && TEXT_INPUT_TYPES.has(n.type)) return n;
  return null;
};

function fieldTarget(el: FieldEl | null): FieldTarget | null {
  if (!el) return null;
  const { selectionStart: start, selectionEnd: end } = el;
  if (start === null || end === null || start === end) return null;
  return new FieldTarget(el, start, end);
}

function rangeTarget(): EditableTarget | NullTarget | null {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return null;
  const range = sel.getRangeAt(0).cloneRange();
  const text = range.toString();
  if (!text.trim()) return null;

  const start = range.commonAncestorContainer;
  let el: HTMLElement | null = start instanceof HTMLElement ? start : start.parentElement;
  if (el?.isContentEditable) {
    while (el.parentElement?.isContentEditable) el = el.parentElement; // up to the editing host
    return new EditableTarget(el, range);
  }
  return new NullTarget(text, range, M.plainText); // plain page text: not replaceable, the window anchors to the range
}

/** Target of the current selection: a focused field's selection first, then the document selection. */
export function targetFromSelection(): PageTarget | null {
  return fieldTarget(asField(document.activeElement)) ?? rangeTarget();
}
