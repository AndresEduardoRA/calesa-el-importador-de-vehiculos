import { requireProfile } from "@/lib/auth";
import { getPerspective } from "@/lib/perspective";
import { getLiveMode } from "@/lib/live";
import { LiveProvider } from "@/components/live-provider";
import { LiveCameraOverlay } from "@/components/live-camera-overlay";
import { Sidebar } from "@/components/sidebar";
import { TopbarApp } from "@/components/topbar-app";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const profile = await requireProfile();
  const { role: perspective, allowed } = await getPerspective();
  const live = await getLiveMode();

  return (
    <LiveProvider initialLive={live}>
      <div className="flex min-h-screen">
        <Sidebar
          profile={profile}
          perspective={perspective}
          allowed={allowed}
          live={live}
        />
        <div className="flex min-w-0 flex-1 flex-col">
          <TopbarApp
            profile={profile}
            perspective={perspective}
            allowed={allowed}
            live={live}
          />
          <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
            <div className="mx-auto w-full max-w-6xl space-y-6 fade-up">
              {children}
            </div>
          </main>
        </div>
      </div>
      {live && <div className="live-frame" aria-hidden />}
      {live && <LiveCameraOverlay />}
    </LiveProvider>
  );
}
