import { CustomerApp } from "@/components/customer-app";
import { routes } from "@/lib/routes";

export default function Home() {
  return <CustomerApp routes={routes} />;
}
