import type { Answers, ConditionGroup, ConditionRule } from "@/lib/types";

/**
 * Client-side mirror of App\Services\Forms\ConditionEvaluator. The server re-evaluates every condition
 * on validation and submission, so this only drives what is shown.
 */
export function isEmptyValue(value: unknown): boolean {
  if (value === null || value === undefined || value === false) return true;
  if (typeof value === "string") return value.trim() === "";
  if (Array.isArray(value)) return value.length === 0;
  if (typeof value === "object") {
    return Object.entries(value as Record<string, unknown>).every(([k, v]) => k === "_id" || isEmptyValue(v));
  }
  return false;
}

function normalize(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value).trim().toLowerCase();
}

function isNumeric(value: unknown): boolean {
  if (typeof value === "number") return Number.isFinite(value);
  return typeof value === "string" && value.trim() !== "" && !Number.isNaN(Number(value));
}

function contains(actual: unknown, expected: unknown): boolean {
  if (Array.isArray(actual)) return actual.map(normalize).includes(normalize(expected));
  const needle = normalize(expected);
  return needle !== "" && normalize(actual).includes(needle);
}

export function evaluateRule(rule: ConditionRule, answers: Answers): boolean {
  const actual = answers[rule.field ?? ""];
  const expected = rule.value;
  switch (rule.operator ?? "equals") {
    case "equals":
      return normalize(actual) === normalize(expected);
    case "not_equals":
      return normalize(actual) !== normalize(expected);
    case "contains":
      return contains(actual, expected);
    case "not_contains":
      return !contains(actual, expected);
    case "greater_than":
      return isNumeric(actual) && isNumeric(expected) && Number(actual) > Number(expected);
    case "less_than":
      return isNumeric(actual) && isNumeric(expected) && Number(actual) < Number(expected);
    case "is_empty":
      return isEmptyValue(actual);
    case "is_not_empty":
      return !isEmptyValue(actual);
    case "includes_option":
      return Array.isArray(actual) ? actual.map(normalize).includes(normalize(expected)) : normalize(actual) === normalize(expected);
    default:
      return false;
  }
}

export function passes(condition: ConditionGroup | null | undefined, answers: Answers): boolean {
  if (!condition || !condition.rules || condition.rules.length === 0) return true;
  const logic = condition.logic === "or" ? "or" : "and";
  for (const rule of condition.rules) {
    const result = "rules" in rule ? passes(rule as ConditionGroup, answers) : evaluateRule(rule as ConditionRule, answers);
    if (logic === "or" && result) return true;
    if (logic === "and" && !result) return false;
  }
  return logic === "and";
}
