"use client";

import { useSyncExternalStore } from "react";

function part(): string {
  const h = new Date().getHours();
  return h < 12 ? "morning" : h < 17 ? "afternoon" : "evening";
}

export function Greeting({ name }: { name: string }) {
  const p = useSyncExternalStore(
    () => () => {},
    part,
    () => "day",
  );
  return <>Good {p}, {name}.</>;
}
