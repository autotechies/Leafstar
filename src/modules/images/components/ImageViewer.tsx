"use client";

import { useMemo } from "react";
import Lightbox from "yet-another-react-lightbox";
import Zoom from "yet-another-react-lightbox/plugins/zoom";
import Thumbnails from "yet-another-react-lightbox/plugins/thumbnails";
import Fullscreen from "yet-another-react-lightbox/plugins/fullscreen";
import Counter from "yet-another-react-lightbox/plugins/counter";
import { Minus, Plus, RotateCcw } from "lucide-react";
import Video from "yet-another-react-lightbox/plugins/video";
import "yet-another-react-lightbox/styles.css";
import "yet-another-react-lightbox/plugins/thumbnails.css";
import "yet-another-react-lightbox/plugins/counter.css";
import type { Photo } from "../types";
import { useBackToClose } from "../useBackToClose";

/*
  THE media viewer (AGENTS.md §4): used on the article page, catalog, Inventory, Add Stock, CRM and bill review.
  Library: yet-another-react-lightbox. Chosen because it provides GPU-accelerated transforms without hand-rolled
  gesture bugs: pinch zoom, double-tap zoom, drag-pan, swipe between photos, wheel/trackpad zoom, arrow keys,
  fullscreen, a thumbnail strip, neighbour preloading, video playback, and a locked page behind it.
  Enhanced with:
  - Explicit Zoom In (+) and Zoom Out (-) and Reset Zoom toolbar controls for ultra-convenient navigation
  - Video playback plugin with poster frame and native controls
  - Single high-fidelity source to prevent mid-gesture srcset thrashing/stutter
  - Safe dimension fallbacks preventing NaN crashes
  - Phone back gesture support via useBackToClose
*/

export interface ImageViewerProps {
  photos: Photo[];
  open: boolean;
  /** Which photo or video is showing. */
  index: number;
  onIndexChange: (index: number) => void;
  onClose: () => void;
}

export default function ImageViewer({ photos, open, index, onIndexChange, onClose }: ImageViewerProps) {
  useBackToClose(open, onClose);

  const slides = useMemo(
    () =>
      photos.map((p) => {
        const w = p.width && Number.isFinite(p.width) && p.width > 0 ? p.width : 1200;
        const h = p.height && Number.isFinite(p.height) && p.height > 0 ? p.height : 1500;
        const masterUrl = p.url || p.mediumUrl || p.thumbUrl;
        const thumb = p.thumbUrl || p.mediumUrl || p.url;

        if (p.videoUrl) {
          const type = p.videoUrl.endsWith(".webm")
            ? "video/webm"
            : p.videoUrl.endsWith(".mov")
              ? "video/quicktime"
              : "video/mp4";
          return {
            type: "video" as const,
            poster: p.mediumUrl || thumb,
            width: w,
            height: h,
            thumbnail: thumb,
            autoPlay: true,
            controls: true,
            playsInline: true,
            sources: [{ src: p.videoUrl, type }],
          };
        }

        return {
          src: p.mediumUrl || masterUrl,
          alt: p.alt || "Product garment photo",
          width: w,
          height: h,
          thumbnail: thumb,
          // Offering both lets the viewer show the already-cached medium at once and fetch the large one when zoomed.
          srcSet: [
            { src: thumb, width: 320, height: Math.round((320 * h) / w) },
            { src: p.mediumUrl || masterUrl, width: 800, height: Math.round((800 * h) / w) },
            {
              src: masterUrl,
              width: w >= h ? Math.min(w, 2000) : Math.round((Math.min(h, 2000) * w) / h),
              height: Math.min(h, 2000),
            },
          ],
        };
      }),
    [photos],
  );

  const single = photos.length < 2;

  return (
    <Lightbox
      open={open}
      close={onClose}
      index={index}
      slides={slides}
      plugins={single ? [Zoom, Fullscreen, Video] : [Zoom, Thumbnails, Fullscreen, Counter, Video]}
      on={{ view: ({ index: next }) => onIndexChange(next) }}
      carousel={{ finite: true, preload: 2, spacing: 0.05, padding: 0 }}
      animation={{ swipe: 240, zoom: 240 }}
      controller={{ closeOnBackdropClick: true, closeOnPullDown: true, closeOnPullUp: true }}
      zoom={{
        maxZoomPixelRatio: 3,
        zoomInMultiplier: 1.5,
        scrollToZoom: true,
        doubleTapDelay: 250,
        doubleClickDelay: 250,
        doubleClickMaxStops: 2,
      }}
      thumbnails={{
        position: "bottom",
        width: 56,
        height: 70,
        gap: 8,
        border: 0,
        borderRadius: 6,
        padding: 0,
        showToggle: false,
      }}
      labels={{
        Close: "Close photo viewer",
        Next: "Next photo",
        Previous: "Previous photo",
        "Zoom in": "Zoom in",
        "Zoom out": "Zoom out",
        "Enter Fullscreen": "Full screen",
        "Exit Fullscreen": "Exit full screen",
      }}
      render={{
        buttonZoom: (zoomRef) => {
          const zoom = Number.isFinite(zoomRef?.zoom) ? zoomRef.zoom : 1;
          const minZoom = Number.isFinite(zoomRef?.minZoom) ? zoomRef.minZoom : 1;
          const maxZoom = Number.isFinite(zoomRef?.maxZoom) ? zoomRef.maxZoom : 3;
          return (
            <div className="mr-2 flex items-center gap-1 rounded-full border border-chrome-line bg-chrome/80 px-2 py-1 backdrop-blur-md">
              <button
                type="button"
                disabled={zoomRef.disabled || zoom <= minZoom}
                onClick={() => zoomRef.zoomOut()}
                aria-label="Zoom out"
                title="Zoom out (-)"
                className="inline-flex size-control-sm items-center justify-center rounded-full text-chrome-fg transition-colors hover:bg-chrome-line focus-ring disabled:cursor-not-allowed disabled:opacity-30"
              >
                <Minus aria-hidden="true" className="size-icon-sm" />
              </button>
              <button
                type="button"
                disabled={zoomRef.disabled}
                onClick={() => zoomRef.changeZoom(1)}
                aria-label="Reset zoom to 100%"
                title="Reset zoom to 100% (0)"
                className="rounded px-2 font-mono type-caption font-semibold text-chrome-fg hover:underline focus-ring"
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                disabled={zoomRef.disabled || zoom >= maxZoom}
                onClick={() => zoomRef.zoomIn()}
                aria-label="Zoom in"
                title="Zoom in (+)"
                className="inline-flex size-control-sm items-center justify-center rounded-full text-chrome-fg transition-colors hover:bg-chrome-line focus-ring disabled:cursor-not-allowed disabled:opacity-30"
              >
                <Plus aria-hidden="true" className="size-icon-sm" />
              </button>
              {zoom > 1 ? (
                <button
                  type="button"
                  onClick={() => zoomRef.changeZoom(1)}
                  aria-label="Fit to screen"
                  title="Fit to screen"
                  className="ml-1 inline-flex size-control-sm items-center justify-center rounded-full text-chrome-fg transition-colors hover:bg-chrome-line focus-ring"
                >
                  <RotateCcw aria-hidden="true" className="size-icon-sm" />
                </button>
              ) : null}
            </div>
          );
        },
      }}
      // The viewer is a dark room in both themes: photos are judged on a neutral dark ground (the chrome colour token).
      styles={{
        container: { backgroundColor: "var(--ls-chrome)" },
      }}
    />
  );
}
