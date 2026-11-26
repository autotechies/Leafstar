"use client";

import { supabaseBrowser } from "@/lib/supabase/browser";
import {
  IMAGE_BUCKET,
  MAX_UPLOAD_BYTES,
  MAX_VIDEO_UPLOAD_BYTES,
  STAGING_BUCKET,
  isAcceptedType,
  isAcceptedVideoType,
  type ProcessedImage,
} from "./constants";

/*
  Browser side of media upload (photos & videos):
  1. For images: get staging upload address, upload file, call /api/images/process.
  2. For videos: extract a poster frame, process the poster to get optimized thumbnails & folder,
     sign video upload directly into article-images under the same folder, and stream directly.
*/

export class UploadError extends Error {}

export function isVideoFile(file: File): boolean {
  const name = file.name.toLowerCase();
  const byName = /\.(mp4|webm|mov)$/.test(name);
  const byType = file.type ? isAcceptedVideoType(file.type) : byName;
  return Boolean(byType || byName);
}

function looksAcceptable(file: File): string | null {
  if (file.size === 0) return "This file is empty.";
  if (isVideoFile(file)) {
    if (file.size > MAX_VIDEO_UPLOAD_BYTES) return "This video is larger than 100 MB. Choose a smaller clip.";
    return null;
  }
  const name = file.name.toLowerCase();
  const byName = /\.(jpe?g|png|webp|heic|heif)$/.test(name);
  // iPhones sometimes hand over HEIC with an empty type.
  const byType = file.type ? isAcceptedType(file.type) : byName;
  if (!byType && !byName) return "Use a JPG, PNG, WEBP, HEIC photo or an MP4, WebM, MOV video.";
  if (file.size > MAX_UPLOAD_BYTES) return "This photo is larger than 25 MB. Choose a smaller one.";
  return null;
}

async function postJson<T>(url: string, body: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  } catch {
    throw new UploadError("No connection. Check your network and try again.");
  }
  const data = (await response.json().catch(() => null)) as ({ ok: true } & T) | { ok: false; error?: string } | null;
  if (!response.ok || !data || data.ok !== true) {
    throw new UploadError((data && "error" in data && data.error) || "The upload failed. Please try again.");
  }
  return data as T;
}

export function extractVideoPoster(file: File): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const video = document.createElement("video");
    video.preload = "metadata";
    video.muted = true;
    video.playsInline = true;

    const url = URL.createObjectURL(file);
    video.src = url;

    const cleanUp = () => {
      URL.revokeObjectURL(url);
      video.remove();
    };

    video.onloadedmetadata = () => {
      // Seek slightly into the video to avoid initial black frames
      video.currentTime = Math.min(0.5, Math.max(0, (video.duration || 1) / 4));
    };

    video.onseeked = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = video.videoWidth || 1080;
        canvas.height = video.videoHeight || 1350;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          cleanUp();
          reject(new UploadError("Could not capture video poster frame."));
          return;
        }
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        canvas.toBlob(
          (blob) => {
            cleanUp();
            if (blob) resolve(blob);
            else reject(new UploadError("Could not generate video poster image."));
          },
          "image/jpeg",
          0.9,
        );
      } catch (err) {
        cleanUp();
        reject(err instanceof Error ? err : new UploadError("Could not read video."));
      }
    };

    video.onerror = () => {
      cleanUp();
      reject(new UploadError("Could not play or read this video file. Ensure it is a valid MP4, WebM, or MOV clip."));
    };
  });
}

export async function uploadVideo(file: File): Promise<ProcessedImage> {
  const problem = looksAcceptable(file);
  if (problem) throw new UploadError(problem);

  // 1. Capture poster frame
  const posterBlob = await extractVideoPoster(file);
  const posterFile = new File([posterBlob], "poster.jpg", { type: "image/jpeg" });

  // 2. Upload and process the poster frame
  const posterImage = await uploadImageFile(posterFile);

  // 3. Request signed upload URL for the video in the SAME folder
  const signedVideo = await postJson<{ path: string; token: string; publicUrl: string; folder: string }>(
    "/api/uploads/sign",
    {
      contentType: file.type || "video/mp4",
      size: file.size,
      folder: posterImage.folder,
      isVideo: true,
      filename: file.name,
    },
  );

  // 4. Upload video directly to Supabase storage
  const { error } = await supabaseBrowser()
    .storage.from(IMAGE_BUCKET)
    .uploadToSignedUrl(signedVideo.path, signedVideo.token, file, {
      contentType: file.type || "video/mp4",
    });

  if (error) {
    throw new UploadError("The video upload did not finish. Check your network and try again.");
  }

  return {
    ...posterImage,
    videoUrl: signedVideo.publicUrl,
  };
}

async function uploadImageFile(file: File): Promise<ProcessedImage> {
  const problem = looksAcceptable(file);
  if (problem) throw new UploadError(problem);

  const signed = await postJson<{ path: string; token: string }>("/api/uploads/sign", { contentType: file.type, size: file.size });
  const { error } = await supabaseBrowser().storage.from(STAGING_BUCKET).uploadToSignedUrl(signed.path, signed.token, file, {
    contentType: file.type || "application/octet-stream",
  });
  if (error) throw new UploadError("The upload did not finish. Check your network and try again.");

  const processed = await postJson<{ image: ProcessedImage }>("/api/images/process", { path: signed.path });
  return processed.image;
}

export async function uploadPhoto(file: File): Promise<ProcessedImage> {
  if (isVideoFile(file)) {
    return uploadVideo(file);
  }
  return uploadImageFile(file);
}

export const uploadMedia = uploadPhoto;
