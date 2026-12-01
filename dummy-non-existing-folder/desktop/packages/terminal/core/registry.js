/**
 * CommandRegistry. `register(def)` adds a command; registering the same name shadows the previous one and
 * returns an unsubscribe that restores it. A game module (Stage 1/2 system commands) registers through the
 * same seam later without touching the core built-ins.
 */

export function createRegistry() {
  /** @type {Map<string, import('./types.js').CommandDef[]>} name -> stack, top of stack is active */
  const stacks = new Map();

  return {
    /** @param {import('./types.js').CommandDef} def @returns {() => void} unsubscribe */
    register(def) {
      const stack = stacks.get(def.name) ?? [];
      stack.push(def);
      stacks.set(def.name, stack);
      let live = true;
      return () => {
        if (!live) return;
        live = false;
        const s = stacks.get(def.name);
        if (!s) return;
        const idx = s.lastIndexOf(def);
        if (idx !== -1) s.splice(idx, 1);
        if (s.length === 0) stacks.delete(def.name);
      };
    },
    get(name) {
      const s = stacks.get(name);
      return s && s.length ? s[s.length - 1] : undefined;
    },
    list(opts = {}) {
      const out = [];
      for (const s of stacks.values()) {
        const def = s[s.length - 1];
        if (def && (opts.includeHidden || !def.hidden)) out.push(def);
      }
      return out.sort((a, b) => a.name.localeCompare(b.name));
    },
  };
}
