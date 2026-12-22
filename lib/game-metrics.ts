// Only fixed labels. Never record cookies, team names, query strings or response bodies.
const buckets = [0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10, 20, 30, 60, Infinity];
export class GameMetrics {
  private active = 0;
  private counts = new Map<string, number>();
  private timings = new Map<string, {sum: number; bins: number[]}>();

  begin(method: "GET" | "POST") {
    const start = performance.now();
    this.active++;
    return (status: number) => {
      this.active--;
      const seconds = (performance.now() - start) / 1000;
      const key = 'method="' + method + '",status="' + status + '"';
      this.counts.set(key, (this.counts.get(key) ?? 0) + 1);
      const sample = this.timings.get(method) ?? {sum: 0, bins: buckets.map(() => 0)};
      sample.sum += seconds;
      buckets.forEach((bound, index) => { if (seconds <= bound) sample.bins[index]++; });
      this.timings.set(method, sample);
    };
  }

  text(queue: number, waiting = 0) {
    const lines = ["cricket_in_flight " + this.active, "cricket_queue_depth " + queue,
      "cricket_postgres_waiting " + waiting,
      "cricket_process_resident_bytes " + process.memoryUsage.rss(), "# TYPE cricket_requests_total counter"];
    for (const [key, count] of this.counts) lines.push("cricket_requests_total{" + key + "} " + count);
    const name = "cricket_request_duration_seconds";
    lines.push("# TYPE " + name + " histogram");
    for (const [method, {sum, bins}] of this.timings) {
      const label = 'method="' + method + '"';
      buckets.forEach((bound, i) => lines.push(name + "_bucket{" + label + ',le="' +
        (Number.isFinite(bound) ? bound : "+Inf") + '"} ' + bins[i]));
      lines.push(name + "_sum{" + label + "} " + sum, name + "_count{" + label + "} " + bins.at(-1));
    }
    return lines.join("\n") + "\n";
  }
}
