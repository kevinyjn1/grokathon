import { connection, type NextRequest } from "next/server";
import { assertAgent } from "@/lib/auth";
import { readJson, respond } from "@/lib/http";
import type { NarrationLine, Playlist, RiderBrief } from "@/lib/plan";
import { writePlan } from "@/lib/store";

type Context = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, context: Context) {
  await connection();
  const { id } = await context.params;
  return respond(async () => {
    assertAgent(req);
    const body = await readJson(req);
    const ride = writePlan(
      id,
      {
        routeId: typeof body.routeId === "string" ? body.routeId : undefined,
        lockRoute: typeof body.routeId === "string",
        playlist: isPlaylist(body.playlist) ? body.playlist : null,
        narration: Array.isArray(body.narration) ? (body.narration as NarrationLine[]) : null,
        riderBrief: isBrief(body.riderBrief) ? body.riderBrief : null,
      },
      "grok",
    );
    return { ride };
  });
}

function isPlaylist(value: unknown): value is Playlist {
  if (!value || typeof value !== "object") return false;
  const playlist = value as Playlist;
  return typeof playlist.name === "string" && Array.isArray(playlist.tracks);
}

function isBrief(value: unknown): value is RiderBrief {
  if (!value || typeof value !== "object") return false;
  return typeof (value as RiderBrief).headline === "string";
}
