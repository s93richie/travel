import type { Metadata } from "next";
import { browserIdentity } from "@/lib/trip-server";
import { chatGPTSignInPath } from "../chatgpt-auth";
import Planner from "../planner";

export const dynamic="force-dynamic";
export const metadata: Metadata = {
  title: "共用旅程｜旅途手帳",
  robots: {index:false,follow:false},
  referrer: "strict-origin-when-cross-origin",
};

export default async function Page() {
  const user=await browserIdentity();
  return <Planner shared shareSignInUrl={user?undefined:chatGPTSignInPath("/share?resume=1")}/>;
}
