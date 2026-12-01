import { redirect } from "next/navigation";

export const metadata = { title: "Driver" };

export default function DrivePage() {
  redirect("/driver");
}
