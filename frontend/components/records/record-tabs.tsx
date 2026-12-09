"use client";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { RecordManager } from "./record-manager";

export type RecordTabItem = { value: string; label: string; entity?: string; description?: string; content?: React.ReactNode };

/** Inner tabs for client pages that combine several record types. */
export function RecordTabs({ clientId, items, defaultValue }: { clientId: string; items: RecordTabItem[]; defaultValue?: string }) {
  return (
    <Tabs defaultValue={defaultValue ?? items[0]?.value} className="gap-4">
      <div className="overflow-x-auto">
        <TabsList>
          {items.map((i) => (
            <TabsTrigger key={i.value} value={i.value}>
              {i.label}
            </TabsTrigger>
          ))}
        </TabsList>
      </div>
      {items.map((i) => (
        <TabsContent key={i.value} value={i.value}>
          {i.content ?? (i.entity ? <RecordManager entity={i.entity} clientId={clientId} heading={i.label} description={i.description} /> : null)}
        </TabsContent>
      ))}
    </Tabs>
  );
}
