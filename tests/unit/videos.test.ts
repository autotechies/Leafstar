import { describe, expect, it } from "vitest";
import {
  ACCEPTED_VIDEO_TYPES,
  MAX_VIDEO_UPLOAD_BYTES,
  isAcceptedMediaType,
  isAcceptedVideoType,
} from "@/modules/images/constants";
import { photoSchema } from "@/modules/stock/schemas";
import { toPhoto, type UploadedPhoto } from "@/modules/images/components/PhotoUploader";
import { isVideoFile } from "@/modules/images/upload";

describe("video constants and types", () => {
  it("accepts supported video MIME types", () => {
    for (const type of ACCEPTED_VIDEO_TYPES) {
      expect(isAcceptedVideoType(type)).toBe(true);
      expect(isAcceptedMediaType(type)).toBe(true);
      expect(isAcceptedVideoType(type.toUpperCase())).toBe(true);
    }
  });

  it("refuses unsupported video or audio formats", () => {
    for (const bad of ["video/x-msvideo", "video/avi", "video/mkv", "audio/mp3", "application/zip", ""]) {
      expect(isAcceptedVideoType(bad)).toBe(false);
      expect(isAcceptedMediaType(bad)).toBe(false);
    }
  });

  it("allows 100 MB max video upload size", () => {
    expect(MAX_VIDEO_UPLOAD_BYTES).toBe(100 * 1024 * 1024);
  });
});

describe("photoSchema with optional videoUrl", () => {
  const basePhoto = {
    folder: "0123456789abcdef0123456789abcdef",
    thumbUrl: "https://example.com/thumb.webp",
    mediumUrl: "https://example.com/medium.webp",
    url: "https://example.com/large.webp",
    blurDataUrl: "data:image/webp;base64,abc",
    width: 1200,
    height: 1500,
  };

  it("validates standard image without videoUrl", () => {
    const result = photoSchema.safeParse(basePhoto);
    expect(result.success).toBe(true);
  });

  it("validates media with valid videoUrl", () => {
    const withVideo = {
      ...basePhoto,
      videoUrl: "https://example.com/storage/v1/object/public/article-images/folder/video.mp4",
    };
    const result = photoSchema.safeParse(withVideo);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.videoUrl).toBe(withVideo.videoUrl);
    }
  });

  it("rejects invalid videoUrl format", () => {
    const invalidVideo = {
      ...basePhoto,
      videoUrl: "not-a-valid-url",
    };
    const result = photoSchema.safeParse(invalidVideo);
    expect(result.success).toBe(false);
  });
});

describe("isVideoFile helper", () => {
  it("identifies video files by type or extension", () => {
    const mp4File = new File(["dummy"], "sample.mp4", { type: "video/mp4" });
    const webmFile = new File(["dummy"], "sample.webm", { type: "video/webm" });
    const movFile = new File(["dummy"], "clip.mov", { type: "video/quicktime" });
    const emptyTypeMp4 = new File(["dummy"], "clip.mp4", { type: "" });

    expect(isVideoFile(mp4File)).toBe(true);
    expect(isVideoFile(webmFile)).toBe(true);
    expect(isVideoFile(movFile)).toBe(true);
    expect(isVideoFile(emptyTypeMp4)).toBe(true);
  });

  it("returns false for regular image files", () => {
    const jpgFile = new File(["dummy"], "photo.jpg", { type: "image/jpeg" });
    const pngFile = new File(["dummy"], "graphic.png", { type: "image/png" });
    const textFile = new File(["dummy"], "notes.txt", { type: "text/plain" });

    expect(isVideoFile(jpgFile)).toBe(false);
    expect(isVideoFile(pngFile)).toBe(false);
    expect(isVideoFile(textFile)).toBe(false);
  });
});

describe("toPhoto mapping", () => {
  it("maps video item with videoUrl and alt text", () => {
    const item: UploadedPhoto = {
      key: "item-123",
      status: "done",
      preview: "blob:http://localhost/123",
      file: null,
      image: {
        folder: "0123456789abcdef0123456789abcdef",
        thumbUrl: "https://example.com/thumb.webp",
        mediumUrl: "https://example.com/medium.webp",
        url: "https://example.com/large.webp",
        blurDataUrl: "data:image/webp;base64,xyz",
        width: 1080,
        height: 1350,
        videoUrl: "https://example.com/video.mp4",
      },
    };

    const photo = toPhoto(item, "Navy check shirt", 0);
    expect(photo).not.toBeNull();
    expect(photo?.videoUrl).toBe("https://example.com/video.mp4");
    expect(photo?.alt).toBe("Navy check shirt video 1");
  });

  it("maps image item without videoUrl", () => {
    const item: UploadedPhoto = {
      key: "item-456",
      status: "done",
      preview: "blob:http://localhost/456",
      file: null,
      image: {
        folder: "0123456789abcdef0123456789abcdef",
        thumbUrl: "https://example.com/thumb.webp",
        mediumUrl: "https://example.com/medium.webp",
        url: "https://example.com/large.webp",
        blurDataUrl: "data:image/webp;base64,xyz",
        width: 1600,
        height: 2000,
      },
    };

    const photo = toPhoto(item, "White cotton shirt", 1);
    expect(photo).not.toBeNull();
    expect(photo?.videoUrl).toBeNull();
    expect(photo?.alt).toBe("White cotton shirt photo 2");
  });
});
