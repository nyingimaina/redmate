/** Async queue: moves that arrive before anyone asks are buffered; asks before arrival wait. */
export class MoveQueue<T> {
  private items: T[] = []
  private waiters: ((v: T) => void)[] = []
  push(v: T) {
    const w = this.waiters.shift()
    if (w) w(v)
    else this.items.push(v)
  }
  next(): Promise<T> {
    const v = this.items.shift()
    return v !== undefined ? Promise.resolve(v) : new Promise((res) => this.waiters.push(res))
  }
}
