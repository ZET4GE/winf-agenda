import { getToday } from "@/db/queries";
import { CaptureProvider } from "@/components/capture-context";
import { BottomNav, MobileTop, Sidebar } from "@/components/nav";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { inboxNew } = await getToday();
  return (
    <CaptureProvider>
      <Sidebar inbox={inboxNew} />
      <MobileTop inbox={inboxNew} />
      <main className="min-w-0 px-4 pb-32 pt-5 lg:ml-60 lg:px-8 lg:pb-12 lg:pt-8">
        <div className="mx-auto max-w-7xl">{children}</div>
      </main>
      <BottomNav />
    </CaptureProvider>
  );
}
