"use client";

import type { ReactNode } from "react";
import { useColumns } from "@/features/notes/hooks/use-columns";
import { useSearchParams } from "@/lib/app-router";
import { NotesView } from "./notes-view";

/** In columns, the list stays on screen while notes open beside it. */
export default function NotesLayout({ children }: { children: ReactNode }) {
  const search = useSearchParams();
  const tagId = search.get("tagId");
  const untagged = !tagId && search.has("untagged");
  const isColumns = useColumns();
  if (!isColumns) return children;
  return (
    <NotesView
      key={untagged ? "untagged" : (tagId ?? "")}
      tagId={tagId}
      untagged={untagged}
      openNote={children}
    />
  );
}
