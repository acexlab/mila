/** Runs a few jobs at a time. The rest wait in order, and when too many are waiting a new one is refused with `full()`. */
export class Slots {
  private busy = 0;
  private readonly queue: (() => void)[] = [];
  constructor(private readonly running: number, private readonly waiting: number, private readonly full: () => Error) {}

  async run<T>(job: () => Promise<T>): Promise<T> {
    if (this.busy < this.running) this.busy++;
    else if (this.queue.length >= this.waiting) throw this.full();
    else await new Promise<void>((go) => this.queue.push(go));
    try {
      return await job();
    } finally {
      const next = this.queue.shift();
      if (next) next(); // hands its place over, so `busy` stays the same
      else this.busy--;
    }
  }
}
