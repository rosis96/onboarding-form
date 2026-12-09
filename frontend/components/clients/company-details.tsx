import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { humanize } from "@/lib/format";

function render(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (Array.isArray(value)) return value.map((v) => (typeof v === "object" ? JSON.stringify(v) : String(v))).join(", ") || "—";
  if (typeof value === "object") return JSON.stringify(value, null, 2);
  return String(value);
}

/** Read-only view of company_details captured from the client's forms. Plain text only. */
export function CompanyDetails({ details }: { details: Record<string, unknown> }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base font-medium">Additional company details</CardTitle>
        <CardDescription>Captured from the client&apos;s form answers. Read only.</CardDescription>
      </CardHeader>
      <CardContent>
        <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
          {Object.entries(details).map(([key, value]) => (
            <div key={key} className="min-w-0">
              <dt className="text-xs text-muted-foreground">{humanize(key)}</dt>
              <dd className="mt-0.5 text-sm break-words whitespace-pre-wrap">{render(value)}</dd>
            </div>
          ))}
        </dl>
      </CardContent>
    </Card>
  );
}
