import { NextResponse } from "next/server";
import { HttpError } from "@/lib/errors";
import type { Ride } from "@/lib/types";

export function rideEventStream(beforeCount: number, ride: Ride) {
  const spoken = ride.messages
    .slice(beforeCount)
    .filter((message) => message.from === "grok")
    .map((message) => message.text)
    .join("\n\n");
  const parts: string[] = [];
  let buffer = "";
  for (const piece of spoken.split(/(\s+)/)) {
    buffer += piece;
    if (buffer.length >= 28) {
      parts.push(buffer);
      buffer = "";
    }
  }
  if (buffer) parts.push(buffer);
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      const send = (event: string, data: unknown) => {
        controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      };
      for (const text of parts) send("token", { text });
      if (ride.scenic?.stops.length) {
        send("places", { stops: ride.scenic.stops.map((stop) => ({ id: stop.id, name: stop.name })) });
      }
      send("done", { ride });
      controller.close();
    },
  });
  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}

export function chatError(error: unknown) {
  if (error instanceof HttpError) return NextResponse.json({ error: error.message }, { status: error.status });
  console.error(error);
  return NextResponse.json({ error: "Something went wrong" }, { status: 500 });
}
