export function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

export function reorderList(list, fromIndex, toIndex) {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= list.length ||
    toIndex >= list.length ||
    fromIndex === toIndex
  ) {
    return list.slice();
  }
  const next = list.slice();
  const [item] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, item);
  return next;
}

export class History {
  constructor(initial) {
    this.past = [];
    this.present = clone(initial);
    this.future = [];
  }

  get canUndo() {
    return this.past.length > 0;
  }

  get canRedo() {
    return this.future.length > 0;
  }

  push(next) {
    this.past.push(this.present);
    this.present = clone(next);
    this.future = [];
    return this.present;
  }

  undo() {
    if (!this.canUndo) return this.present;
    this.future.push(this.present);
    this.present = this.past.pop();
    return this.present;
  }

  redo() {
    if (!this.canRedo) return this.present;
    this.past.push(this.present);
    this.present = this.future.pop();
    return this.present;
  }

  replace(next) {
    this.present = clone(next);
    return this.present;
  }
}
