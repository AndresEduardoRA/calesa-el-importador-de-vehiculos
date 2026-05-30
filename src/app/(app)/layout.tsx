import { requireProfile } from "@/lib/auth";
import { Sidebar } from "@/components/sidebar";
import { TopbarApp } from "@/components/topbar-app";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const profile = await requireProfile();

  return (
    <div className="flex min-h-screen">
      <Sidebar profile={profile} />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopbarApp profile={profile} />
        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <div className="mx-auto w-full max-w-6xl space-y-6 fade-up">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
