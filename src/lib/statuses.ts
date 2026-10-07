export const ESTIMATE_STATUSES = ["DRAFT", "READY", "SENT", "VIEWED", "ACCEPTED", "DECLINED", "WON", "LOST"] as const;
export type EstimateStatus = (typeof ESTIMATE_STATUSES)[number];

export const PROJECT_STATUSES = ["LEAD", "ESTIMATING", "ESTIMATE_READY", "PROPOSAL_SENT", "ACCEPTED", "SCHEDULED", "IN_PROGRESS", "COMPLETED", "LOST"] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];
