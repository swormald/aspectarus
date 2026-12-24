// Holds an app's state. Every change goes through set, and subscribers are told about it.
export function createState(initial) {
  let state = { ...initial };
  const listeners = new Set();
  return {
    get: () => state,
    set(changes) {
      state = { ...state, ...changes };
      for (const listener of [...listeners]) listener(state, changes);
    },
    subscribe(listener) {
      listeners.add(listener);
      listener(state, state);
      return () => listeners.delete(listener);
    },
  };
}
