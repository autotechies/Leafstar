import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { apiStaff, isSameOrigin, jsonError } from "@/lib/api";
import { rateLimitAllow } from "@/lib/rate-limit";
import { supabaseAdmin } from "@/lib/supabase/admin";
import {
  IMAGE_BUCKET,
  MAX_UPLOAD_BYTES,
  MAX_VIDEO_UPLOAD_BYTES,
  STAGING_BUCKET,
  isAcceptedType,
  isAcceptedVideoType,
} from "@/modules/images/constants";

/*
  Step 1 of a media upload (photos & videos):
  Hands the browser a short-lived, single-file upload address.
  Files go straight to Storage to avoid serverless function request body limits.
  Photos go to staging for processing; videos are assigned to the target folder in the public bucket.
*/

const body = z.object({
  contentType: z.string().max(100),
  size: z.number().int().positive(),
  folder: z.string().regex(/^[a-f0-9]{32}$/).optional(),
  isVideo: z.boolean().optional(),
  filename: z.string().max(255).optional(),
});

function videoExt(contentType: string, filename?: string): string {
  const type = contentType.toLowerCase();
  if (type === "video/webm") return "webm";
  if (type === "video/quicktime") return "mov";
  if (filename) {
    const match = filename.toLowerCase().match(/\.(mp4|webm|mov)$/);
    if (match) return match[1];
  }
  return "mp4";
}

export async function POST(request: Request) {
  if (!(await isSameOrigin(request))) return jsonError("Request refused.", 403);
  const staff = await apiStaff();
  if (!staff) return jsonError("Please sign in again.", 401);
  if (!(await rateLimitAllow(`upload-sign:${staff.id}`, 120, 600))) {
    return jsonError("Too many uploads at once. Wait a minute and try again.", 429);
  }

  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError("Request not understood.", 400);
  const { contentType, size, folder, isVideo, filename } = parsed.data;

  const type = contentType.toLowerCase();

  if (isVideo) {
    if (type && !isAcceptedVideoType(type)) {
      return jsonError("Use an MP4, WebM or MOV video.", 415);
    }
    if (size > MAX_VIDEO_UPLOAD_BYTES) {
      return jsonError("This video is larger than 100 MB. Choose a smaller clip.", 413);
    }

    const admin = supabaseAdmin();
    // If a folder was already created for this item's poster image, ensure caller owns it
    const targetFolder = folder ?? randomUUID().replaceAll("-", "");
    if (folder) {
      const { data: record } = await admin
        .from("image_uploads")
        .select("uploaded_by")
        .eq("folder", folder)
        .maybeSingle();
      if (record && record.uploaded_by && record.uploaded_by !== staff.id) {
        return jsonError("Request refused.", 403);
      }
    }

    const ext = videoExt(type, filename);
    const path = `${targetFolder}/video.${ext}`;
    const { data, error } = await admin.storage.from(IMAGE_BUCKET).createSignedUploadUrl(path);
    if (error || !data) {
      console.error("[uploads/sign:video]", error);
      return jsonError("Could not start video upload. Try again.", 500);
    }

    const publicUrl = admin.storage.from(IMAGE_BUCKET).getPublicUrl(path).data.publicUrl;
    return NextResponse.json({ ok: true, path: data.path, token: data.token, publicUrl, folder: targetFolder });
  }

  // Some browsers report HEIC as an empty type; the processor identifies the real format from the bytes.
  if (type && !isAcceptedType(type)) return jsonError("Use a JPG, PNG, WEBP or HEIC photo.", 415);
  if (size > MAX_UPLOAD_BYTES) return jsonError("This photo is larger than 25 MB. Choose a smaller one.", 413);

  const path = `${staff.id}/${randomUUID()}`;
  const { data, error } = await supabaseAdmin().storage.from(STAGING_BUCKET).createSignedUploadUrl(path);
  if (error || !data) {
    console.error("[uploads/sign]", error);
    return jsonError("Could not start the upload. Try again.", 500);
  }
  return NextResponse.json({ ok: true, path: data.path, token: data.token });
}
