import { DoneScreen } from "./DoneScreen";

export default async function Page({ params }: PageProps<"/job/[id]/done">) {
  const { id } = await params;
  return <DoneScreen id={id} />;
}
