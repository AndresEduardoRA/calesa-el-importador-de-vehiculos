import { requireProfile } from "@/lib/auth";
import { getPerspective } from "@/lib/perspective";
import { getLiveMode } from "@/lib/live";
import { LiveProvider } from "@/components/live-provider";
import { LiveCameraOverlay } from "@/components/live-camera-overlay";
import { LiveParticles } from "@/components/live-particles";
import { Sidebar } from "@/components/sidebar";
import { TopbarApp } from "@/components/topbar-app";
import { cn } from "@/lib/utils";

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
      <div className={cn("flex min-h-screen", live && "live-cursor")}>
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
      {live && <LiveParticles />}
      {live && <div className="live-frame" aria-hidden />}
      {live && (
        <LiveCameraOverlay
          advisor={{
            fullName: profile.full_name,
            phone: profile.phone,
            website: profile.website,
            handle: profile.handle,
            ig: profile.social_ig,
            tiktok: profile.social_tiktok,
            wa: profile.social_wa,
            x: profile.social_x,
            fb: profile.social_fb,
            yt: profile.social_yt,
          }}
        />
      )}
    </LiveProvider>
  );
}
