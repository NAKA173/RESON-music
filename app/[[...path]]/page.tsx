import { notFound } from "next/navigation";
export const dynamic = "force-dynamic";
export default async function Page({params}:{params:Promise<{path?:string[]}>}) {
  const path = (await params).path ?? [];
  const top = ["discover","following","report","messages","studio","moderation","account","about"];
  if (path.length && !(path.length === 1 && top.includes(path[0])) && !(path.length === 2 && ["artist","scene"].includes(path[0]))) notFound();
  return null;
}
