"use client";

import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { addDays, format, parseISO, subDays } from "date-fns";
import { BarChart3 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/app/empty-state";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export type SubmissionDay = { day: string; kind: "onboarding" | "infrastructure" | string; total: number | string };

const RANGE_DAYS: Record<string, number | null> = { "7d": 7, "30d": 30, "90d": 90, "365d": 365, all: null };

const SERIES = [
  { key: "onboarding", label: "Onboarding", color: "var(--chart-1)" },
  { key: "infrastructure", label: "Infrastructure", color: "var(--chart-2)" },
] as const;

type Row = { day: string; onboarding: number; infrastructure: number };

/** Builds one row per day. Days without submissions are real zeros within the selected range. */
function buildRows(data: SubmissionDay[], range: string): Row[] {
  const byDay = new Map<string, Row>();
  for (const d of data) {
    const key = String(d.day).slice(0, 10);
    const row = byDay.get(key) ?? { day: key, onboarding: 0, infrastructure: 0 };
    if (d.kind === "onboarding" || d.kind === "infrastructure") row[d.kind] += Number(d.total) || 0;
    byDay.set(key, row);
  }
  const days = RANGE_DAYS[range];
  // Long ranges and "all time" only plot days that have data, to keep bars legible.
  if (!days || days > 90) return [...byDay.values()].sort((a, b) => a.day.localeCompare(b.day));
  const rows: Row[] = [];
  const start = subDays(new Date(), days - 1);
  for (let i = 0; i < days; i++) {
    const key = format(addDays(start, i), "yyyy-MM-dd");
    rows.push(byDay.get(key) ?? { day: key, onboarding: 0, infrastructure: 0 });
  }
  return rows;
}

const tickLabel = (day: string) => {
  try {
    return format(parseISO(day), "d MMM");
  } catch {
    return day;
  }
};

export function SubmissionsChart({ data, range }: { data: SubmissionDay[]; range: string }) {
  const [showTable, setShowTable] = useState(false);
  const rows = useMemo(() => buildRows(data, range), [data, range]);
  const total = rows.reduce((sum, r) => sum + r.onboarding + r.infrastructure, 0);

  if (total === 0) {
    return <EmptyState icon={BarChart3} title="No submissions in this period" description="Submitted onboarding and infrastructure forms will appear here." />;
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <ul className="flex flex-wrap gap-4 text-xs text-muted-foreground" aria-label="Legend">
          {SERIES.map((s) => (
            <li key={s.key} className="flex items-center gap-1.5">
              <span aria-hidden className="size-2.5 rounded-sm" style={{ background: s.color }} />
              {s.label}: <span className="font-medium text-foreground tabular-nums">{rows.reduce((n, r) => n + r[s.key], 0)}</span>
            </li>
          ))}
        </ul>
        <Button variant="ghost" size="sm" onClick={() => setShowTable((v) => !v)} aria-pressed={showTable}>
          {showTable ? "Show chart" : "Show as table"}
        </Button>
      </div>
      {showTable ? (
        <div className="max-h-72 overflow-auto rounded-md border">
          <Table>
            <caption className="sr-only">Submissions per day</caption>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead className="text-right">Onboarding</TableHead>
                <TableHead className="text-right">Infrastructure</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows
                .filter((r) => r.onboarding + r.infrastructure > 0)
                .map((r) => (
                  <TableRow key={r.day}>
                    <TableCell>{tickLabel(r.day)}</TableCell>
                    <TableCell className="text-right tabular-nums">{r.onboarding}</TableCell>
                    <TableCell className="text-right tabular-nums">{r.infrastructure}</TableCell>
                  </TableRow>
                ))}
            </TableBody>
          </Table>
        </div>
      ) : (
        <div className="h-64 w-full" role="img" aria-label={`Bar chart of ${total} form submissions per day, split by onboarding and infrastructure. Use "Show as table" for the values.`}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: -16 }} barCategoryGap={rows.length > 40 ? 1 : 4}>
              <CartesianGrid vertical={false} stroke="var(--border)" />
              <XAxis dataKey="day" tickFormatter={tickLabel} tickLine={false} axisLine={false} fontSize={11} minTickGap={24} stroke="var(--muted-foreground)" />
              <YAxis allowDecimals={false} tickLine={false} axisLine={false} fontSize={11} width={40} stroke="var(--muted-foreground)" />
              <Tooltip
                cursor={{ fill: "var(--muted)" }}
                labelFormatter={(l) => tickLabel(String(l))}
                contentStyle={{ borderRadius: 8, border: "1px solid var(--border)", background: "var(--popover)", fontSize: 12, color: "var(--foreground)" }}
              />
              {SERIES.map((s, i) => (
                <Bar
                  key={s.key}
                  dataKey={s.key}
                  name={s.label}
                  stackId="a"
                  fill={s.color}
                  stroke="var(--background)"
                  strokeWidth={1}
                  radius={i === SERIES.length - 1 ? [4, 4, 0, 0] : [0, 0, 0, 0]}
                  maxBarSize={28}
                />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
