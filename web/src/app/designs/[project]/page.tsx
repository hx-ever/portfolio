import { notFound } from "next/navigation";
import DesignsView from "@/components/DesignsView";
import { projectMetadata } from "@/lib/identity";
import { SHOWCASES } from "@/lib/sections";

type Props = { params: Promise<{ project: string }> };

export const dynamicParams = false;

export function generateStaticParams() {
  return SHOWCASES.map(({ id }) => ({ project: id }));
}

async function projectIndex({ params }: Props) {
  const { project } = await params;
  const index = SHOWCASES.findIndex(({ id }) => id === project);
  if (index < 0) notFound();
  return index;
}

export async function generateMetadata(props: Props) {
  return projectMetadata(SHOWCASES[await projectIndex(props)]);
}

export default async function ProjectPage(props: Props) {
  return <DesignsView projectIndex={await projectIndex(props)} />;
}
