import type { NewReport, ReportRepository } from "./report-types";

export class MemoryReportRepository implements ReportRepository {
  readonly items: NewReport[] = [];
  constructor(private max = 5000) {}
  async insert(r: NewReport) { this.items.push(r); if (this.items.length > this.max) this.items.shift(); }
}
