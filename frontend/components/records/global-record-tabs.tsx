"use client";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { GlobalRecordTable } from "./global-record-table";

/** Inner tabs for global module pages covering several record types. */
export function GlobalRecordTabs({ items }: { items: { value: string; label: string; entity: string }[] }) {
  return (
    <Tabs defaultValue={items[0]?.value} className="gap-4">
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
          <GlobalRecordTable entity={i.entity} />
        </TabsContent>
      ))}
    </Tabs>
  );
}
