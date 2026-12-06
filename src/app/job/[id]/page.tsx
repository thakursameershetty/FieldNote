import { JobScreen } from "./JobScreen";

export default async function Page({ params }: PageProps<"/job/[id]">) {
  const { id } = await params;
  return <JobScreen id={id} />;
}
