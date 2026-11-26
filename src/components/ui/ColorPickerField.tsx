"use client";

import { useId } from "react";
import { Palette } from "lucide-react";
import { cx } from "@/lib/cx";
import { DEFAULT_COLOUR_HEX } from "@/modules/stock/constants";

export interface ShadePreset {
  name: string;
  hex: string;
}

interface ColorPickerFieldProps {
  label?: string;
  value: string;
  onChange: (hex: string) => void;
  /** Optional presets prop kept for caller compatibility; custom shades are chosen via the swatch or hex input. */
  presets?: readonly ShadePreset[];
  error?: string;
}

/**
 * Prominent colour picker: a large 44×44 clickable colour swatch (backed by the native colour wheel)
 * paired with a readable #RRGGBB hex code input.
 */
export function ColorPickerField({ label = "Shade", value, onChange, error }: ColorPickerFieldProps) {
  const id = useId();
  const hexId = `${id}-hex`;

  // Keep a valid 6-digit hex for the native <input type="color"> even while the user is typing.
  const validHex = /^#[0-9A-Fa-f]{6}$/.test(value) ? value : DEFAULT_COLOUR_HEX;

  function handleHexInput(raw: string) {
    const cleaned = raw.toUpperCase().replace(/[^#0-9A-F]/g, "");
    const withHash = cleaned.startsWith("#") ? cleaned : `#${cleaned}`;
    onChange(withHash.slice(0, 7));
  }

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <label htmlFor={hexId} className="type-small font-semibold text-fg">
        {label}
      </label>
      <div className="flex min-w-0 items-center gap-3">
        {/* Large clickable colour swatch wrapping the native <input type="color"> so it never renders as a thin line. */}
        <label
          className="relative inline-flex h-control w-control shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-md border-2 border-border-strong shadow-1 focus-within:ring-2 focus-within:ring-ring"
          // Product colour is data, not a design token.
          style={{ backgroundColor: validHex }}
          title="Tap to pick a shade"
        >
          <input
            type="color"
            aria-label={`${label} colour wheel`}
            value={validHex}
            onChange={(e) => onChange(e.target.value.toUpperCase())}
            className="absolute inset-0 size-full cursor-pointer opacity-0"
          />
          <Palette aria-hidden="true" className="pointer-events-none size-icon-sm text-chrome-fg drop-shadow" />
        </label>

        <input
          id={hexId}
          type="text"
          value={value}
          maxLength={7}
          placeholder="Hex code"
          spellCheck={false}
          aria-invalid={error ? true : undefined}
          onChange={(e) => handleHexInput(e.target.value)}
          className={cx(
            "h-control min-w-24 flex-1 rounded-md border bg-surface px-3 font-mono type-small uppercase text-fg focus-ring",
            error ? "border-danger" : "border-border-strong",
          )}
        />
      </div>

      {error ? (
        <p role="alert" className="type-small text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
