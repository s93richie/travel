import { redirect } from "next/navigation";
import { visitor } from "@/lib/trip-server";
import Planner from "../planner";

export const dynamic = "force-dynamic";

export default async function Page() {
  if (!await visitor()) redirect("/");
  return <Planner />;
}
