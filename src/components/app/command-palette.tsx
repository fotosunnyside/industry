"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { BookOpen, Calculator, FolderKanban, LayoutTemplate, Loader2, Shapes, User } from "lucide-react";
import { Command, CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";

export function useCommandPalette() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return { open, setOpen };
}

interface SearchResult {
  type: "project" | "client" | "estimate" | "assembly" | "item" | "template";
  id: string;
  title: string;
  subtitle: string;
  href: string;
}

const GROUPS: { type: SearchResult["type"]; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { type: "project", label: "Projects", icon: FolderKanban },
  { type: "estimate", label: "Estimates", icon: Calculator },
  { type: "client", label: "Clients", icon: User },
  { type: "assembly", label: "Assemblies", icon: Shapes },
  { type: "item", label: "Cost items", icon: BookOpen },
  { type: "template", label: "Templates", icon: LayoutTemplate },
];

export function CommandPalette({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const visible = open && q.trim().length >= 2 ? results : [];

  useEffect(() => {
    if (!open || q.trim().length < 2) return;
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`, { signal: ctrl.signal });
        if (res.ok) setResults((await res.json()).results);
      } catch {
        /* aborted */
      } finally {
        setLoading(false);
      }
    }, 180);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [q, open]);

  return (
    <CommandDialog open={open} onOpenChange={onOpenChange} title="Search Industry" description="Search projects, clients, estimates, assemblies, cost items and templates" >
      <Command shouldFilter={false}>
      <CommandInput placeholder="Search projects, clients, assemblies, cost items…" value={q} onValueChange={setQ} />
      <CommandList>
        {loading && (
          <div className="flex items-center gap-2 px-4 py-3 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Searching…
          </div>
        )}
        {!loading && q.trim().length >= 2 && <CommandEmpty>No results. Try “drywall”, “impact window” or a client name.</CommandEmpty>}
        {GROUPS.map((g) => {
          const items = visible.filter((r) => r.type === g.type);
          if (!items.length) return null;
          return (
            <CommandGroup key={g.type} heading={g.label}>
              {items.map((r) => (
                <CommandItem
                  key={`${r.type}-${r.id}`}
                  value={`${r.type}-${r.id}`}
                  onSelect={() => {
                    onOpenChange(false);
                    router.push(r.href);
                  }}
                >
                  <g.icon className="size-4" />
                  <div className="min-w-0">
                    <div className="truncate">{r.title}</div>
                    <div className="truncate text-xs text-muted-foreground">{r.subtitle}</div>
                  </div>
                </CommandItem>
              ))}
            </CommandGroup>
          );
        })}
      </CommandList>
      </Command>
    </CommandDialog>
  );
}
