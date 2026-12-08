export class ImportQueue {
  constructor(lanes, invoke, change) {
    this.lanes = lanes;
    this.invoke = invoke;
    this.change = change;
    this.waiting = [];
    this.running = new Set();
    this.highWater = 0;
    this.closed = false;
    this.settled = null;
  }

  enqueue(job) {
    if (this.closed) throw new Error('Batch already started');
    this.waiting.push(job);
  }

  run() {
    if (this.closed) throw new Error('Batch cannot be submitted twice');
    this.closed = true;
    return new Promise(resolve => {
      this.settled = resolve;
      this.pump();
    });
  }

  pump() {
    while (this.waiting.length && this.running.size < this.lanes) {
      const job = this.waiting.shift();
      job.status = 'running';
      job.start = performance.now();
      this.running.add(job);
      this.highWater = Math.max(this.highWater, this.running.size);
      this.change();
      Promise.resolve()
        .then(() => this.invoke(job))
        .then(() => {
          job.status = 'ready';
        }, error => {
          job.status = 'failed';
          job.error = String(error.message);
        })
        .finally(() => {
          job.finish = performance.now();
          this.running.delete(job);
          this.change();
          this.pump();
        });
    }
    if (this.running.size === 0 && this.waiting.length === 0 && this.settled) {
      const resolve = this.settled;
      this.settled = null;
      resolve(this.highWater);
    }
  }
}
