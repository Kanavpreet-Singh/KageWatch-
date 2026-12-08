"use client";

import { usePathname } from "next/navigation";
import { Segmented } from "@/components/ui/segmented";
import { RANGES, RANGE_KEYS, type RangeKey } from "@/server/services/ranges";

/** The selected period lives in the URL, so a view can be shared. */
export function RangePicker({ value }: { value: RangeKey }) {
  const path = usePathname();
  return (
    <Segmented
      label="Time period"
      value={value}
      options={RANGE_KEYS.map((key) => ({ value: key, label: RANGES[key].label, href: `${path}?range=${key}` }))}
    />
  );
}
