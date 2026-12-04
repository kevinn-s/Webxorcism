/**
 * The Incident Report (stage2 Phase 5): five questions and the lessons learned, written into the game state one
 * field at a time (`report/set-field`, `report/add-lesson`, `report/submit`). It is the last thing the player does.
 *
 * It is registered from the host once the desktop is ready, through the same seams the other applications use
 * (`sys.registerApp`, `sys.programExtras`), so no vendored file changes. Every string is set with `textContent` or
 * as an input value, never as markup.
 */
import type { GameBridge } from './game-bridge';

export const REPORT_APP_ID = 'incident-report';
export const REPORT_TITLE = 'Incident Report';

type Fields = 'who' | 'what' | 'where' | 'why' | 'how';
const QUESTIONS: readonly { field: Fields; label: string; hint: string }[] = [
  { field: 'who', label: 'Who', hint: 'Who was involved, or affected?' },
  { field: 'what', label: 'What', hint: 'What happened?' },
  { field: 'where', label: 'Where', hint: 'Where did it start, and what did it reach?' },
  { field: 'why', label: 'Why', hint: 'Why was it possible?' },
  { field: 'how', label: 'How', hint: 'How did it happen, step by step?' },
];

interface WindowLike {
  body: HTMLElement;
  closed: boolean;
}
export interface ReportHost {
  registerApp(app: { id: string; title: string; icon: string; open: (args?: Record<string, unknown>) => unknown }): void;
  wm: { create(opts: Record<string, unknown>): WindowLike };
  programExtras?: unknown[];
  desktopExtras?: unknown[];
  refreshDesktop?: () => void;
  open?: (id: string) => unknown;
}

function el<K extends keyof HTMLElementTagNameMap>(doc: Document, tag: K, props: Record<string, string> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const node = doc.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'text') node.textContent = v;
    else node.setAttribute(k, v);
  }
  node.append(...kids);
  return node;
}

export function registerIncidentReport(host: ReportHost, game: GameBridge): void {
  let current: WindowLike | null = null;
  const open = () => {
    if (current && !current.closed) return current;
    const win = host.wm.create({ title: REPORT_TITLE, icon: 'notepad', width: 520, height: 560, minWidth: 380, minHeight: 360 });
    current = win;
    const doc = win.body.ownerDocument;
    const report = () => game.select('report');
    const root = el(doc, 'div', { class: 'ir', style: 'display:flex;flex-direction:column;gap:6px;padding:8px;height:100%;overflow:auto;box-sizing:border-box;font:12px/1.35 Tahoma,sans-serif' });
    root.append(el(doc, 'p', { style: 'margin:0', text: 'What happened here, and what would stop it happening again? Fill all five and add at least one lesson.' }));

    const inputs = new Map<Fields, HTMLTextAreaElement>();
    for (const q of QUESTIONS) {
      const id = `ir-${q.field}`;
      const area = el(doc, 'textarea', { id, class: 'sunken', rows: '3', 'aria-describedby': `${id}-hint`, style: 'width:100%;box-sizing:border-box;resize:vertical;font:inherit' });
      area.value = report()[q.field];
      area.addEventListener('change', () => void game.dispatch({ t: 'report/set-field', field: q.field, value: area.value }));
      inputs.set(q.field, area);
      root.append(el(doc, 'label', { for: id, style: 'font-weight:bold', text: q.label }), el(doc, 'span', { id: `${id}-hint`, style: 'color:#444', text: q.hint }), area);
    }

    root.append(el(doc, 'label', { for: 'ir-lesson', style: 'font-weight:bold', text: 'Lessons learned' }));
    const list = el(doc, 'ul', { style: 'margin:0;padding-left:18px' });
    const lesson = el(doc, 'input', { id: 'ir-lesson', type: 'text', class: 'sunken', style: 'flex:1', maxlength: '300' });
    const add = el(doc, 'button', { type: 'button', class: 'win-button', text: 'Add' });
    const addRow = el(doc, 'div', { style: 'display:flex;gap:6px' }, lesson, add);
    const submit = el(doc, 'button', { type: 'button', class: 'win-button', text: 'Submit report', style: 'align-self:flex-end' });
    const status = el(doc, 'p', { role: 'status', 'aria-live': 'polite', style: 'margin:0' });
    root.append(list, addRow, submit, status);

    const ready = () => {
      const r = report();
      return QUESTIONS.every((q) => r[q.field].trim() !== '') && r.lessons.some((l) => l.trim() !== '');
    };
    function paint() {
      const r = report();
      for (const [field, area] of inputs) {
        if (doc.activeElement !== area && area.value !== r[field]) area.value = r[field];
        area.disabled = r.submitted;
      }
      list.replaceChildren(
        ...r.lessons.map((text, index) => {
          const remove = el(doc, 'button', { type: 'button', class: 'win-button', text: 'Remove', 'aria-label': `Remove lesson ${index + 1}`, style: 'margin-left:6px' });
          remove.disabled = r.submitted;
          remove.addEventListener('click', () => void game.dispatch({ t: 'report/remove-lesson', index }));
          return el(doc, 'li', {}, el(doc, 'span', { text }), remove);
        }),
      );
      lesson.disabled = r.submitted;
      add.disabled = r.submitted;
      submit.disabled = r.submitted || !ready();
      status.textContent = r.submitted ? 'Report submitted. It cannot be changed.' : ready() ? '' : 'Every question and one lesson are needed before it can be submitted.';
    }
    const addLesson = () => {
      const text = lesson.value.trim();
      if (!text) return;
      game.dispatch({ t: 'report/add-lesson', text });
      lesson.value = '';
    };
    add.addEventListener('click', addLesson);
    lesson.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        addLesson();
      }
    });
    submit.addEventListener('click', () => {
      // A field still being edited is saved first.
      for (const [field, area] of inputs) game.dispatch({ t: 'report/set-field', field, value: area.value });
      if (ready()) game.dispatch({ t: 'report/submit' });
    });
    const off = game.subscribe((changed) => {
      if (changed.includes('report')) paint();
    });
    (win as unknown as { addCleanup?: (fn: () => void) => void }).addCleanup?.(off);
    win.body.append(root);
    paint();
    return win;
  };

  host.registerApp({ id: REPORT_APP_ID, title: REPORT_TITLE, icon: 'notepad', open });
  host.programExtras = [...(host.programExtras ?? []), { id: REPORT_APP_ID, title: REPORT_TITLE, icon: 'notepad' }];
  host.desktopExtras = [...(host.desktopExtras ?? []), { name: REPORT_TITLE, icon: 'notepad', id: REPORT_APP_ID }];
  host.refreshDesktop?.();
}
