import { format, parseISO } from "date-fns";
import type { ShareBackup, ShareTransferSummary } from "@/services/ExpenseTrackerService";

export const formatBytes = (bytes: number): string => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

export const countLabel = (n: number, one: string, many: string): string =>
  `${n.toLocaleString()} ${n === 1 ? one : many}`;

export const formatCode = (code: string): string => `${code.slice(0, 3)} ${code.slice(3)}`;

export const describeSummary = (s: ShareTransferSummary): string => {
  const parts = [countLabel(s.expenses, "expense", "expenses")];
  if (s.otherRecords > 0) parts.push(countLabel(s.otherRecords, "other record", "other records"));
  if (s.firstDate && s.lastDate) {
    parts.push(`${format(parseISO(s.firstDate), "MMM yyyy")} – ${format(parseISO(s.lastDate), "MMM yyyy")}`);
  }
  parts.push(formatBytes(s.bytes));
  return parts.join(" · ");
};

export const describeBackup = (b: ShareBackup): string => {
  const from = b.fromName ?? "another device";
  switch (b.reason) {
    case "merge":
      return `Before merging data from ${from}`;
    case "replace":
      return `Before replacing with data from ${from}`;
    case "restore":
      return "Before restoring a backup";
    case "import":
      return "Before importing a backup file";
    default:
      return "Before a share";
  }
};

export const formatBackupTime = (b: ShareBackup): string =>
  b.createdAt ? format(parseISO(b.createdAt), "MMM d, yyyy 'at' h:mm a") : "Unknown time";
