import { connection } from "next/server";
import { CabinView } from "@/components/cabin-view";

export default async function CabinPage({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  return <CabinView id={id} />;
}
