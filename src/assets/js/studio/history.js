// Undo/redo stack of serialisable editor snapshots (images excluded on purpose).
export class History {
  constructor(limit = 80) {
    this.limit = limit;
    this.stack = [];
    this.index = -1;
  }

  reset(snapshot) {
    this.stack = [structuredClone(snapshot)];
    this.index = 0;
  }

  push(snapshot) {
    const s = JSON.stringify(snapshot);
    if (this.index >= 0 && JSON.stringify(this.stack[this.index]) === s) return false;
    this.stack = this.stack.slice(0, this.index + 1);
    this.stack.push(JSON.parse(s));
    if (this.stack.length > this.limit) this.stack.shift();
    this.index = this.stack.length - 1;
    return true;
  }

  get canUndo() {
    return this.index > 0;
  }

  get canRedo() {
    return this.index < this.stack.length - 1;
  }

  undo() {
    if (!this.canUndo) return null;
    this.index--;
    return structuredClone(this.stack[this.index]);
  }

  redo() {
    if (!this.canRedo) return null;
    this.index++;
    return structuredClone(this.stack[this.index]);
  }
}
