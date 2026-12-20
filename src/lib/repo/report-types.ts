export interface NewReport { greetingSlug: string; reason: string; createdAt: Date }
export interface ReportRepository { insert(r: NewReport): Promise<void> }
