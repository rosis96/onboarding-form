"use client";

import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { humanize } from "@/lib/format";

export const TYPE_LABELS: Record<string, string> = {
  auto: "Detect automatically",
  company_name: "Company name",
  domain: "Domain",
  subdomain: "Subdomain",
  email: "Email address",
  linkedin_company: "LinkedIn company URL",
  linkedin_profile: "LinkedIn profile URL",
  website: "Website",
};

export function CategorySelect({
  id,
  value,
  onChange,
  categories,
  label = "Category",
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  categories: Record<string, string>;
  label?: string;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {Object.entries(categories).map(([k, l]) => (
            <SelectItem key={k} value={k}>
              {l}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

export function TypeSelect({ id, value, onChange, types, label = "Entry type" }: { id: string; value: string; onChange: (v: string) => void; types: string[]; label?: string }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {["auto", ...types].map((t) => (
            <SelectItem key={t} value={t}>
              {TYPE_LABELS[t] ?? humanize(t)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

