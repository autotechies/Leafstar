/** One processed photo or video, as stored in article_images and returned by /api/images/process. */
export interface Photo {
  /** Stable key for React lists. */
  id: string;
  thumbUrl: string;
  mediumUrl: string;
  /** The large master used for zoom. */
  url: string;
  blurDataUrl?: string | null;
  width: number;
  height: number;
  alt: string;
  /** If present, this media item is a video streamable from this URL. */
  videoUrl?: string | null;
}
