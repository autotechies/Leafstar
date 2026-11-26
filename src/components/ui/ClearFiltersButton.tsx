"use client";

import { RotateCcw } from "lucide-react";
import { Button, type ButtonVariant } from "./Button";

export interface ClearFiltersButtonProps {
  /** Only renders when a filter, search query, or non-default sort/range is active. */
  active: boolean;
  onClick: () => void;
  label?: string;
  variant?: Extract<ButtonVariant, "ghost" | "secondary">;
  className?: string;
}

/** Reusable 44px-tall reset action for filterable lists and search bars. */
export function ClearFiltersButton({
  active,
  onClick,
  label = "Clear filters",
  variant = "ghost",
  className,
}: ClearFiltersButtonProps) {
  if (!active) return null;
  return (
    <Button
      type="button"
      variant={variant}
      size="md"
      icon={<RotateCcw aria-hidden="true" className="size-icon-sm" />}
      onClick={onClick}
      className={className}
    >
      {label}
    </Button>
  );
}
