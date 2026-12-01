import { connection } from "next/server";
import { StatusPage } from "@/components/status-page";

export default async function RidePage({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  return <StatusPage id={id} />;
}
