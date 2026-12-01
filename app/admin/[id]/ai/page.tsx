import { notFound,redirect } from "next/navigation";
import { chatGPTSignInPath } from "../../../chatgpt-auth";
import { resolveProjectAccess } from "@/lib/project-access";
import { findProject,projectData,projectId } from "@/lib/projects";
import { siteIdentity } from "@/lib/trip-server";
import AiProjectPanel from "./project-ai-panel";

export const dynamic="force-dynamic";

export default async function Page({params}:{params:Promise<{id:string}>}) {
  const {id}=await params;
  if(!projectId.safeParse(id).success)notFound();
  const user=await siteIdentity();
  if(!user)redirect(chatGPTSignInPath("/admin/"+id+"/ai"));
  const access=await resolveProjectAccess(user,id);
  if(!access)notFound();
  const project=await findProject(id);
  if(!project)notFound();
  const {trip}=projectData(project);
  return <AiProjectPanel id={id} title={trip.title} currency={trip.currency}/>;
}
