"use client";

import { useState } from "react";
import {
  columnVisibilityFeature,
  rowSelectionFeature,
  tableFeatures,
  useTable,
  type ColumnDef,
  type ColumnVisibilityState,
  type RowData,
  type RowSelectionState,
} from "@tanstack/react-table";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, Columns3 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

/** Registered once at module scope so row models stay stable (TanStack Table v9). */
export const dataTableFeatures = tableFeatures({ columnVisibilityFeature, rowSelectionFeature });
export type DataTableFeatures = typeof dataTableFeatures;

declare module "@tanstack/react-table" {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface ColumnMeta<TFeatures, TData extends RowData, TValue> {
    /** Server sort key; when set, the header becomes a sort button. */
    sortKey?: string;
    /** Label used in the column visibility menu. */
    label?: string;
    headerClassName?: string;
    cellClassName?: string;
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type DataTableColumn<T extends RowData> = ColumnDef<DataTableFeatures, T, any>;

export type SortState = { sort: string; direction: "asc" | "desc" } | null;

type Props<T extends RowData> = {
  columns: DataTableColumn<T>[];
  data: T[];
  getRowId: (row: T) => string;
  isLoading?: boolean;
  /** Server pagination */
  page?: number;
  lastPage?: number;
  total?: number;
  perPage?: number;
  onPageChange?: (page: number) => void;
  onPerPageChange?: (perPage: number) => void;
  /** Server sorting */
  sort?: SortState;
  onSortChange?: (sort: SortState) => void;
  /** Selection */
  selectable?: boolean;
  rowSelection?: RowSelectionState;
  onRowSelectionChange?: (selection: RowSelectionState) => void;
  /** Column visibility */
  columnVisibility?: ColumnVisibilityState;
  onColumnVisibilityChange?: (visibility: ColumnVisibilityState) => void;
  toolbar?: React.ReactNode;
  bulkActions?: (selectedIds: string[]) => React.ReactNode;
  empty?: React.ReactNode;
  onRowClick?: (row: T) => void;
  caption?: string;
  className?: string;
};

const emptySelection: RowSelectionState = {};

export function DataTable<T extends RowData>({
  columns,
  data,
  getRowId,
  isLoading,
  page = 1,
  lastPage = 1,
  total,
  perPage,
  onPageChange,
  onPerPageChange,
  sort,
  onSortChange,
  selectable = false,
  rowSelection: controlledSelection,
  onRowSelectionChange,
  columnVisibility: controlledVisibility,
  onColumnVisibilityChange,
  toolbar,
  bulkActions,
  empty,
  onRowClick,
  caption,
  className,
}: Props<T>) {
  const [localSelection, setLocalSelection] = useState<RowSelectionState>(emptySelection);
  const [localVisibility, setLocalVisibility] = useState<ColumnVisibilityState>({});
  const rowSelection = controlledSelection ?? localSelection;
  const columnVisibility = controlledVisibility ?? localVisibility;

  const allColumns: DataTableColumn<T>[] = selectable
    ? [
        {
          id: "_select",
          enableHiding: false,
          meta: { headerClassName: "w-10", cellClassName: "w-10" },
          header: ({ table }) => (
            <Checkbox
              aria-label="Select all rows on this page"
              checked={table.getIsAllPageRowsSelected() ? true : table.getIsSomePageRowsSelected() ? "indeterminate" : false}
              onCheckedChange={(v) => table.toggleAllPageRowsSelected(!!v)}
            />
          ),
          cell: ({ row }) => (
            <Checkbox
              aria-label="Select row"
              checked={row.getIsSelected()}
              onCheckedChange={(v) => row.toggleSelected(!!v)}
              onClick={(e) => e.stopPropagation()}
            />
          ),
        },
        ...columns,
      ]
    : columns;

  const table = useTable({
    features: dataTableFeatures,
    columns: allColumns,
    data,
    getRowId: (row: T) => getRowId(row),
    state: { rowSelection, columnVisibility },
    onRowSelectionChange: (updater) => {
      const next = typeof updater === "function" ? updater(rowSelection) : updater;
      if (onRowSelectionChange) onRowSelectionChange(next);
      else setLocalSelection(next);
    },
    onColumnVisibilityChange: (updater) => {
      const next = typeof updater === "function" ? updater(columnVisibility) : updater;
      if (onColumnVisibilityChange) onColumnVisibilityChange(next);
      else setLocalVisibility(next);
    },
  });

  const selectedIds = Object.keys(rowSelection).filter((k) => rowSelection[k]);
  const hideable = table.getAllLeafColumns().filter((c) => c.getCanHide() && c.id !== "_select");
  const visibleColumnCount = table.getVisibleLeafColumns().length;

  const toggleSort = (key: string) => {
    if (!onSortChange) return;
    if (!sort || sort.sort !== key) onSortChange({ sort: key, direction: "asc" });
    else if (sort.direction === "asc") onSortChange({ sort: key, direction: "desc" });
    else onSortChange(null);
  };

  return (
    <div className={cn("space-y-3", className)}>
      {toolbar || hideable.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-1 flex-wrap items-center gap-2">{toolbar}</div>
          {hideable.length > 0 ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm">
                  <Columns3 aria-hidden />
                  Columns
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                <DropdownMenuLabel>Visible columns</DropdownMenuLabel>
                <DropdownMenuSeparator />
                {hideable.map((column) => (
                  <DropdownMenuCheckboxItem
                    key={column.id}
                    checked={column.getIsVisible()}
                    onCheckedChange={(v) => column.toggleVisibility(!!v)}
                    onSelect={(e) => e.preventDefault()}
                  >
                    {column.columnDef.meta?.label ?? (typeof column.columnDef.header === "string" ? column.columnDef.header : column.id)}
                  </DropdownMenuCheckboxItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </div>
      ) : null}

      {selectable && selectedIds.length > 0 && bulkActions ? (
        <div className="flex flex-wrap items-center gap-2 rounded-md border bg-secondary px-3 py-2 text-sm" role="region" aria-label="Bulk actions">
          <span className="font-medium">{selectedIds.length} selected</span>
          <span className="text-muted-foreground">·</span>
          {bulkActions(selectedIds)}
          <Button variant="ghost" size="sm" className="ml-auto" onClick={() => table.resetRowSelection()}>
            Clear selection
          </Button>
        </div>
      ) : null}

      <div className="overflow-hidden rounded-lg border bg-card">
        <Table>
          {caption ? <caption className="sr-only">{caption}</caption> : null}
          <TableHeader className="bg-secondary/60">
            {table.getHeaderGroups().map((group) => (
              <TableRow key={group.id} className="hover:bg-transparent">
                {group.headers.map((header) => {
                  const meta = header.column.columnDef.meta;
                  const sortKey = meta?.sortKey;
                  const active = sortKey && sort?.sort === sortKey ? sort.direction : null;
                  return (
                    <TableHead
                      key={header.id}
                      className={cn("h-9 text-xs font-medium text-muted-foreground", meta?.headerClassName)}
                      aria-sort={active === "asc" ? "ascending" : active === "desc" ? "descending" : undefined}
                    >
                      {header.isPlaceholder ? null : sortKey && onSortChange ? (
                        <button
                          type="button"
                          className="-ml-1 inline-flex items-center gap-1 rounded px-1 py-0.5 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                          onClick={() => toggleSort(sortKey)}
                        >
                          <table.FlexRender header={header} />
                          {active === "asc" ? (
                            <ArrowUp className="size-3" aria-hidden />
                          ) : active === "desc" ? (
                            <ArrowDown className="size-3" aria-hidden />
                          ) : (
                            <ArrowUpDown className="size-3 opacity-40" aria-hidden />
                          )}
                        </button>
                      ) : (
                        <table.FlexRender header={header} />
                      )}
                    </TableHead>
                  );
                })}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {isLoading && data.length === 0 ? (
              Array.from({ length: 6 }).map((_, i) => (
                <TableRow key={`s${i}`} className="hover:bg-transparent">
                  {Array.from({ length: visibleColumnCount }).map((__, j) => (
                    <TableCell key={j}>
                      <Skeleton className="h-4 w-full max-w-40" />
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : table.getRowModel().rows.length === 0 ? (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={visibleColumnCount} className="p-4">
                  {empty ?? <p className="py-8 text-center text-sm text-muted-foreground">No results.</p>}
                </TableCell>
              </TableRow>
            ) : (
              table.getRowModel().rows.map((row) => (
                <TableRow
                  key={row.id}
                  data-state={row.getIsSelected() ? "selected" : undefined}
                  className={cn(onRowClick && "cursor-pointer")}
                  onClick={onRowClick ? () => onRowClick(row.original) : undefined}
                >
                  {row.getVisibleCells().map((cell) => (
                    <TableCell key={cell.id} className={cn("py-2.5", cell.column.columnDef.meta?.cellClassName)}>
                      <table.FlexRender cell={cell} />
                    </TableCell>
                  ))}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      {onPageChange ? (
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
          <div>{typeof total === "number" ? `${total.toLocaleString()} result${total === 1 ? "" : "s"}` : null}</div>
          <div className="flex items-center gap-3">
            {onPerPageChange && perPage ? (
              <div className="flex items-center gap-2">
                <span className="hidden sm:inline">Rows per page</span>
                <Select value={String(perPage)} onValueChange={(v) => onPerPageChange(Number(v))}>
                  <SelectTrigger size="sm" className="w-18" aria-label="Rows per page">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {[10, 25, 50, 100].map((n) => (
                      <SelectItem key={n} value={String(n)}>
                        {n}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : null}
            <span>
              Page {page} of {Math.max(1, lastPage)}
            </span>
            <div className="flex gap-1">
              <Button variant="outline" size="icon-sm" disabled={page <= 1 || isLoading} onClick={() => onPageChange(page - 1)} aria-label="Previous page">
                <ChevronLeft />
              </Button>
              <Button variant="outline" size="icon-sm" disabled={page >= lastPage || isLoading} onClick={() => onPageChange(page + 1)} aria-label="Next page">
                <ChevronRight />
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
