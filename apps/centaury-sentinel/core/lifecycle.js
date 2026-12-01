/**
 * Disposable scope. Everything that outlives a function call (listeners, subscriptions,
 * timers, observers, child scopes) is registered here and released with one dispose().
 * The window owns a root Scope; each view and each re-render owns a child.
 */
export class Scope {
  /** @type {Array<() => void>} */
  #cleanups = [];
  #disposed = false;

  get disposed() {
    return this.#disposed;
  }

  /** Number of registered cleanups (used by tests to prove nothing accumulates). */
  get size() {
    return this.#cleanups.length;
  }

  /**
   * Register a cleanup. If the scope is already disposed the cleanup runs immediately,
   * so late async work cannot leak resources into a closed window.
   * @param {() => void} fn
   * @returns {() => void} a function that runs the cleanup now and unregisters it
   */
  add(fn) {
    if (this.#disposed) {
      fn();
      return () => {};
    }
    this.#cleanups.push(fn);
    return () => {
      const index = this.#cleanups.indexOf(fn);
      if (index === -1) return;
      this.#cleanups.splice(index, 1);
      fn();
    };
  }

  /**
   * addEventListener with automatic removal.
   * @param {EventTarget} target
   * @param {string} type
   * @param {EventListenerOrEventListenerObject} listener
   * @param {AddEventListenerOptions | boolean} [options]
   */
  on(target, type, listener, options) {
    if (this.#disposed) return () => {};
    target.addEventListener(type, listener, options);
    return this.add(() => target.removeEventListener(type, listener, options));
  }

  /** setTimeout that is cancelled on dispose. */
  timeout(fn, ms) {
    const id = setTimeout(fn, ms);
    return this.add(() => clearTimeout(id));
  }

  /** A scope that is disposed together with this one, or earlier on its own. */
  child() {
    const scope = new Scope();
    const release = () => scope.dispose();
    this.add(release);
    scope.add(() => {
      const index = this.#cleanups.indexOf(release);
      if (index !== -1) this.#cleanups.splice(index, 1);
    });
    return scope;
  }

  /** Run all cleanups once, last registered first. Errors in one cleanup do not stop the rest. */
  dispose() {
    if (this.#disposed) return;
    this.#disposed = true;
    const cleanups = this.#cleanups.splice(0).reverse();
    for (const fn of cleanups) {
      try {
        fn();
      } catch (error) {
        console.error('CENTAURY SENTINEL cleanup failed', error);
      }
    }
  }
}

/** Tiny pub/sub used by services and stores. */
export function createEmitter() {
  /** @type {Set<(...args: any[]) => void>} */
  const listeners = new Set();
  return {
    /** @param {(...args: any[]) => void} fn @returns {() => void} */
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    emit(...args) {
      for (const fn of [...listeners]) {
        try {
          fn(...args);
        } catch (error) {
          console.error('CENTAURY SENTINEL listener failed', error);
        }
      }
    },
    get size() {
      return listeners.size;
    }
  };
}
