import type { ExpenseTrackerService } from "@/services/ExpenseTrackerService";
import { CategorizeRule, Expense, KnownStoreKeys, StoreExpenseMap, Tag } from "@/types/types";
import { normalizeDescription } from "./auto-categorize";
import { getExpenseKind, INCOME_GROUP } from "./expense-utils";

export const ruleMatchFromDescription = (description: string): string => {
  const normalized = normalizeDescription(description);
  const words = normalized.split(" ").filter((t) => t && !/\d/.test(t));
  return words.length > 0 ? words.join(" ") : normalized;
};

export const normalizeRuleMatch = (text: string): string => normalizeDescription(text);

export const ruleMatches = (rule: CategorizeRule, description: string): boolean => {
  const match = normalizeRuleMatch(rule.match);
  if (!match) return false;
  return ` ${normalizeDescription(description)} `.includes(` ${match} `);
};

const canApply = (rule: CategorizeRule, e: Expense): boolean => {
  if (rule.field === "tag") return e.tags.length === 0;
  if (e.group || getExpenseKind(e) !== "expense") return false;
  return rule.value !== INCOME_GROUP || e.amount < 0;
};

const bestRule = (rules: CategorizeRule[], e: Expense, field: CategorizeRule["field"]): CategorizeRule | null => {
  let best: CategorizeRule | null = null;
  for (const rule of rules) {
    if (rule.field !== field || !canApply(rule, e) || !ruleMatches(rule, e.description)) continue;
    if (!best || normalizeRuleMatch(rule.match).length > normalizeRuleMatch(best.match).length) best = rule;
  }
  return best;
};

export type RuleResult = { updated: Expense[]; countByRule: Map<string, number> };

export const applyRules = (expenses: Expense[], rules: CategorizeRule[]): RuleResult => {
  const updated: Expense[] = [];
  const countByRule = new Map<string, number>();
  if (rules.length === 0) return { updated, countByRule };
  const bump = (rule: CategorizeRule) => countByRule.set(rule.id, (countByRule.get(rule.id) ?? 0) + 1);

  for (const e of expenses) {
    const tagRule = bestRule(rules, e, "tag");
    const groupRule = bestRule(rules, e, "group");
    if (!tagRule && !groupRule) continue;
    const next: Expense = { ...e };
    if (tagRule) {
      next.tags = [tagRule.value as Tag];
      bump(tagRule);
    }
    if (groupRule) {
      next.group = groupRule.value;
      bump(groupRule);
    }
    updated.push(next);
  }
  return { updated, countByRule };
};

export const runRulesOnStore = async (
  service: ExpenseTrackerService,
  rules: CategorizeRule[],
): Promise<{ count: number; originals: Expense[]; error?: string }> => {
  if (rules.length === 0) return { count: 0, originals: [] };
  const res = await service.getStoreValue<StoreExpenseMap>(KnownStoreKeys.Expenses);
  if (res.status >= 400) return { count: 0, originals: [], error: res.header };
  const expenses = Object.values(res.message ?? {});
  const { updated } = applyRules(expenses, rules);
  if (updated.length === 0) return { count: 0, originals: [] };
  const byId = new Map(expenses.map((e) => [e.id, e]));
  const write = await service.updateBulkExpenses(
    updated.map((e) => e.id),
    updated,
  );
  if (write.status >= 400) return { count: 0, originals: [], error: write.header };
  return { count: updated.length, originals: updated.map((e) => byId.get(e.id) as Expense) };
};
