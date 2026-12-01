import { getShared, saveProject } from "@/lib/projects";
import { json } from "@/lib/trip-server";

export const dynamic = "force-dynamic";

export async function GET(req:Request) {
  try {
    return await getShared(req);
  } catch {
    return json({error:"暫時無法讀取旅程。"},503);
  }
}

export async function PUT(req:Request) {
  try {
    return await saveProject(req);
  } catch {
    return json({error:"暫時無法儲存旅程。"},503);
  }
}
