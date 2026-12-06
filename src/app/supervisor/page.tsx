"use client";

import { Suspense } from "react";
import { Chats } from "./Chats";

/** Approvals: every technician as a chat; their requests arrive as cards you decide in place. */
export default function Approvals() {
  return (
    <Suspense>
      <Chats />
    </Suspense>
  );
}
