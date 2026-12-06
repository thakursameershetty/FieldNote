"use client";

import { AnimatePresence, motion } from "motion/react";
import { CheckIcon } from "@/components/icons/check";
import { Icon } from "@/components/Icon";

const ITEMS = [
  ["ticket", "Ticket"],
  ["stock", "Stock"],
  ["invoice", "Invoice"],
  ["customer", "Customer"],
] as const;

export function FourUpdates({ updates, dark }: { updates: Record<(typeof ITEMS)[number][0], boolean>; dark?: boolean }) {
  return (
    <div className="grid grid-cols-4 gap-2" aria-label="Four updates">
      {ITEMS.map(([k, label]) => {
        const on = updates[k];
        return (
          <div
            key={k}
            className={`flex min-h-11 items-center justify-center gap-1 rounded-[18px] px-1 text-[11px] font-semibold sm:text-xs transition-colors duration-200 ${
              on ? (dark ? "bg-[#21A861]/[0.16] text-[#5BE49B]" : "bg-done-bg/90 text-done") : dark ? "bg-white/[0.06] text-white/45" : "bg-white/50 text-muted"
            }`}
          >
            <span className={`grid h-4 w-4 shrink-0 place-items-center rounded-full ${on ? "bg-done text-white" : dark ? "border-[1.5px] border-white/25" : "border-[1.5px] border-muted/40"}`}>
              <AnimatePresence>
                {on && (
                  <motion.span
                    key="tick"
                    className="inline-flex"
                    initial={{ scale: 0.4, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ duration: 0.18, ease: "easeOut" }}
                  >
                    <Icon icon={CheckIcon} size={11} play={on} className="text-white" />
                  </motion.span>
                )}
              </AnimatePresence>
            </span>
            {label}
          </div>
        );
      })}
    </div>
  );
}
