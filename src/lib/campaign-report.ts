import type { Broadcast } from "@/types";

const HEADERS = [
  "Campaign", "Template", "Status", "Created at", "Scheduled at", "Audience",
  "Sent", "Delivered", "Read", "Replied", "Failed",
];

function csvCell(value: string | number) {
  if (typeof value === "number") return String(value);
  const safeValue = /^[\s\uFEFF]*[=+@-]|^[\t\r\n]/.test(value) ? `'${value}` : value;
  return `"${safeValue.replaceAll('"', '""')}"`;
}

export function campaignReportCsv(campaigns: readonly Broadcast[]) {
  const rows = campaigns.map((campaign) => [
    campaign.name,
    campaign.template_name,
    campaign.status,
    campaign.created_at,
    campaign.scheduled_at ?? "",
    campaign.total_recipients,
    campaign.sent_count,
    campaign.delivered_count,
    campaign.read_count,
    campaign.replied_count,
    campaign.failed_count,
  ]);
  return "\uFEFF" + [HEADERS, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
}
