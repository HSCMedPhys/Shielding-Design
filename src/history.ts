/**
 * Undo/redo history for the project. Rapid successive changes (typing in a field, dragging a
 * handle) within `mergeMs` of each other become one undo step.
 */
export class History<T> {
  private past: T[] = [];
  private future: T[] = [];
  private last = -Infinity;
  constructor(
    private readonly limit = 100,
    private readonly mergeMs = 700,
  ) {}

  /** Record that `prev` was replaced by a new state at time `now`. */
  record(prev: T, now = Date.now()) {
    if (now - this.last > this.mergeMs) {
      this.past.push(prev);
      if (this.past.length > this.limit) this.past.shift();
    }
    this.last = now;
    this.future = [];
  }

  undo(current: T): T | null {
    const p = this.past.pop();
    if (p === undefined) return null;
    this.future.push(current);
    this.last = -Infinity;
    return p;
  }

  redo(current: T): T | null {
    const n = this.future.pop();
    if (n === undefined) return null;
    this.past.push(current);
    this.last = -Infinity;
    return n;
  }

  /** Start a new step even if the next change comes quickly (e.g. after a discrete action). */
  breakStep() {
    this.last = -Infinity;
  }

  clear() {
    this.past = [];
    this.future = [];
    this.last = -Infinity;
  }

  get canUndo() {
    return this.past.length > 0;
  }
  get canRedo() {
    return this.future.length > 0;
  }
}
