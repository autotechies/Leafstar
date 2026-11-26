"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { ClearFiltersButton } from "@/components/ui/ClearFiltersButton";
import { TextInput } from "@/components/ui/Field";
import { sanitizeSearchQuery } from "@/lib/url-filters";

export function SearchPageForm({ initial }: { initial: string }) {
  const router = useRouter();
  const [q, setQ] = useState(initial);
  const [prevInitial, setPrevInitial] = useState(initial);
  if (prevInitial !== initial) {
    setPrevInitial(initial);
    setQ(initial);
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    const cleaned = sanitizeSearchQuery(q).trim();
    router.push(cleaned ? `/admin/search?q=${encodeURIComponent(cleaned)}` : "/admin/search");
  }

  function clear() {
    setQ("");
    router.push("/admin/search");
  }

  return (
    <form role="search" onSubmit={submit} className="flex flex-wrap items-end gap-3">
      <div className="min-w-0 flex-1"><TextInput label="Search" type="search" autoFocus value={q} onChange={(e) => setQ(sanitizeSearchQuery(e.target.value))} placeholder="SKU, article, buyer, phone or bill number" /></div>
      <div className="flex items-center gap-2">
        <ClearFiltersButton active={Boolean(q.trim() || initial)} label="Clear" onClick={clear} />
        <Button type="submit">Search</Button>
      </div>
    </form>
  );
}
