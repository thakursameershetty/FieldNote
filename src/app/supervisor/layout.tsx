import { PinGate } from "./pin";
import { SupervisorNav } from "./SupervisorNav";

export const metadata = { title: "FieldNote · Supervisor" };

/** Desktop: a sidebar like a chat app, content to its right. Phone: content, tabs at the bottom. */
export default function SupervisorLayout({ children }: LayoutProps<"/supervisor">) {
  return (
    <PinGate>
      <div className="min-h-dvh md:flex">
        <SupervisorNav />
        <div className="min-w-0 flex-1">{children}</div>
      </div>
    </PinGate>
  );
}
