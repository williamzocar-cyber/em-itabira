// photo-review: approve or reject a pending photo (SPEC 7, 12).
// The only place that uses the service-role key, and only after the database
// confirmed (with the caller's own token) that the caller moderates this place.
//
// POST { photo_id: string, action: "approve" | "reject", reason?: string }
import { createClient } from "npm:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function reply(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });
}

const PENDING = "photos-pending";
const PUBLIC = "photos-public";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return reply(405, { error: "not_allowed" });

  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const authorization = req.headers.get("Authorization");
  if (!url || !anonKey || !serviceKey) return reply(500, { error: "generic" });
  if (!authorization) return reply(401, { error: "not_authenticated" });

  let body: { photo_id?: unknown; action?: unknown; reason?: unknown };
  try {
    body = await req.json();
  } catch {
    return reply(400, { error: "generic" });
  }
  const photoId = typeof body.photo_id === "string" ? body.photo_id : null;
  const action =
    body.action === "approve" || body.action === "reject" ? body.action : null;
  const reason =
    typeof body.reason === "string" ? body.reason.slice(0, 500) : null;
  if (!photoId || !action) return reply(400, { error: "generic" });

  // 1. Permission check as the caller (RLS and role rules apply).
  const asUser = createClient(url, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false },
  });
  const { data: info, error: infoError } = await asUser.rpc(
    "photo_review_info",
    {
      target_photo_id: photoId,
    },
  );
  if (infoError || !info) {
    const key =
      infoError?.message === "not_allowed" ? "not_allowed" : "not_found";
    return reply(key === "not_allowed" ? 403 : 404, { error: key });
  }
  const {
    storage_path: mainPath,
    thumb_path: thumbPath,
    moderator_id: moderatorId,
    approved_count,
  } = info as {
    storage_path: string;
    thumb_path: string | null;
    moderator_id: string;
    approved_count: number;
  };
  if (action === "approve" && approved_count >= 10) {
    return reply(409, { error: "too_many_photos" });
  }

  // 2. Files, with the service role.
  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false },
  });
  const paths = [mainPath, ...(thumbPath ? [thumbPath] : [])];

  if (action === "approve") {
    for (const path of paths) {
      const { data: file, error: downloadError } = await admin.storage
        .from(PENDING)
        .download(path);
      if (downloadError || !file) return reply(500, { error: "generic" });
      const { error: uploadError } = await admin.storage
        .from(PUBLIC)
        .upload(path, file, {
          contentType: path.endsWith(".jpg") ? "image/jpeg" : "image/webp",
          upsert: true,
          cacheControl: "31536000",
        });
      if (uploadError) return reply(500, { error: "generic" });
    }
  }

  // 3. Record the decision (also checks the 10-photo limit again, atomically).
  const { error: finishError } = await admin.rpc("finish_photo_review", {
    target_photo_id: photoId,
    moderator: moderatorId,
    approve: action === "approve",
    reason,
  });
  if (finishError) {
    if (action === "approve") await admin.storage.from(PUBLIC).remove(paths);
    const key =
      finishError.message === "too_many_photos" ? "too_many_photos" : "generic";
    return reply(key === "too_many_photos" ? 409 : 500, { error: key });
  }

  // 4. The pending copy is no longer needed (approved: now public; rejected: deleted).
  await admin.storage.from(PENDING).remove(paths);
  return reply(200, { status: action === "approve" ? "approved" : "rejected" });
});
