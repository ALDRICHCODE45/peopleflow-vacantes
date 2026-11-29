"use client";

import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useJobsNavigation } from "./jobs-navigation-context";

/** «20 por página»: changing it navigates to page 1 at the new size through the island (pending state included). */
export function JobsPerPageSelect({ value, sizes }: { value: number; sizes: { size: number; href: string }[] }) {
  const { navigate, pending } = useJobsNavigation();
  const items = sizes.map(({ size }) => ({ value: String(size), label: `${size} por página` }));
  return <div className="flex items-center">
    <Label htmlFor="jobs-per-page" className="sr-only">Vacantes por página</Label>
    <Select value={String(value)} items={items} onValueChange={(next: string | null) => {
      const href = sizes.find(({ size }) => String(size) === next)?.href;
      if (next !== null && next !== String(value) && href) navigate(href);
    }}>
      <SelectTrigger id="jobs-per-page" aria-busy={pending || undefined} className="min-h-11 sm:min-h-9"><SelectValue /></SelectTrigger>
      <SelectContent side="top"><SelectGroup>
        {items.map(item => <SelectItem key={item.value} value={item.value} className="min-h-11 sm:min-h-8">{item.label}</SelectItem>)}
      </SelectGroup></SelectContent>
    </Select>
  </div>;
}
