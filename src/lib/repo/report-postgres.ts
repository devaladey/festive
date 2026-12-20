import type { Queryable } from "./postgres";
import type { NewReport, ReportRepository } from "./report-types";

export const REPORT_INSERT_SQL = "INSERT INTO reports (greeting_slug, reason, created_at) VALUES ($1, $2, $3)";

export class PostgresReportRepository implements ReportRepository {
  constructor(private readonly db: Queryable) {}
  async insert(r: NewReport) { await this.db.query(REPORT_INSERT_SQL, [r.greetingSlug, r.reason, r.createdAt]); }
}
