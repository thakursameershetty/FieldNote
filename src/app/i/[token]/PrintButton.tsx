"use client";

import { FileTextIcon } from "@/components/icons/file-text";
import { Icon } from "@/components/Icon";

export function PrintButton() {
  return (
    <button onClick={() => window.print()} className="no-print inline-flex min-h-11 items-center gap-1.5 rounded-full bg-pastel px-4 text-sm font-medium text-signal">
      <Icon icon={FileTextIcon} size={16} /> Print
    </button>
  );
}
