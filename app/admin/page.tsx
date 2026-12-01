import { redirect } from "next/navigation";
import { browserIdentity } from "@/lib/trip-server";
import { chatGPTSignInPath,chatGPTSignOutPath } from "../chatgpt-auth";
import ProjectDirectory from "./project-directory";

export default async function Page() {
  const user=await browserIdentity();
  if(!user)redirect(chatGPTSignInPath("/admin"));
  return <ProjectDirectory owner={user.owner} signOutUrl={chatGPTSignOutPath("/")}/>;
}
