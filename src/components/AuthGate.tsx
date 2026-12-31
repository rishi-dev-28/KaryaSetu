import { useState } from 'react';
import { ArrowRight, Code2, Loader2 } from 'lucide-react';
import { signInWithGoogle } from '../lib/firebase';
import type { ThemeMode } from '../lib/theme';
import { Button, ErrorBanner, Footer, ThemeToggle } from './ui';

const HERO_IMAGE = '/src/assets/images/cs_student_desk_hero_1798641503717.jpg';
const TEAM_IMAGE = '/src/assets/images/cs_team_hackathon_collab_1798641505397.jpg';

export function AuthGate({
  theme,
  onToggleTheme,
  onOpenAdmin,
}: {
  theme: ThemeMode;
  onToggleTheme: () => void;
  onOpenAdmin: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [teamImgFailed, setTeamImgFailed] = useState(false);

  const handleSignIn = async () => {
    setBusy(true);
    setError(null);
    try {
      await signInWithGoogle();
    } catch (err: unknown) {
      const msg =
        err instanceof Error && err.message.includes('popup-closed-by-user')
          ? 'Sign-in was cancelled. Please try again when ready.'
          : err instanceof Error
            ? err.message
            : 'Could not sign in. Please try again.';
      setError(msg);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F1F5F9] transition-colors">
      {/* Clean 3-zone top bar */}
      <header className="sticky top-0 z-30 border-b border-[#E2E8F0] dark:border-[#1E293B] bg-white/95 dark:bg-[#0F172A]/95 backdrop-blur-xs">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="font-display text-lg font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC] whitespace-nowrap shrink-0"
          >
            KaryaSetu
          </a>

          <nav
            className="hidden md:flex items-center gap-6 text-sm font-medium text-[#475569] dark:text-[#CBD5E1]"
            aria-label="Primary"
          >
            <a
              href="#features"
              className="hover:text-[#0F172A] dark:hover:text-[#F8FAFC] transition-colors whitespace-nowrap shrink-0"
            >
              Features
            </a>
            <a
              href="#workflows"
              className="hover:text-[#0F172A] dark:hover:text-[#F8FAFC] transition-colors whitespace-nowrap shrink-0"
            >
              For CS Teams
            </a>
            <button
              type="button"
              onClick={onOpenAdmin}
              className="hover:text-[#0F172A] dark:hover:text-[#F8FAFC] transition-colors whitespace-nowrap shrink-0"
            >
              Admin
            </button>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <ThemeToggle theme={theme} onToggle={onToggleTheme} compact />
            <Button size="sm" onClick={handleSignIn} disabled={busy}>
              {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Sign in
            </Button>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* Hero section */}
        <section className="max-w-6xl mx-auto px-6 py-14 md:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <p className="text-xs font-medium text-[#0F766E] dark:text-[#2DD4BF] mb-3">
                Built for computer science students and project teams
              </p>
              <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC] leading-[1.12]">
                Ship semester projects, labs, and hackathons calmly.
              </h1>
              <p className="mt-5 text-base sm:text-lg text-[#475569] dark:text-[#CBD5E1] leading-relaxed max-w-xl">
                Plan Better. Work Smarter. Achieve More. Keep coursework deadlines, team sprints,
                role-based permissions, and email reminders inside one clean workspace instead of
                scattered chats.
              </p>

              <div className="mt-7 max-w-md space-y-3">
                <ErrorBanner message={error} onDismiss={() => setError(null)} />
                <div className="flex flex-wrap items-center gap-3">
                  <Button onClick={handleSignIn} disabled={busy}>
                    {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                    Continue with Google
                    {!busy && <ArrowRight className="h-4 w-4" />}
                  </Button>
                  <a
                    href="#features"
                    className="inline-flex items-center px-3 py-2 text-sm font-medium text-[#334155] dark:text-[#CBD5E1] hover:text-[#0F766E] dark:hover:text-[#2DD4BF] transition-colors whitespace-nowrap"
                  >
                    Explore features
                  </a>
                </div>
                <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                  Your profile is created automatically on first sign-in. Switch between light and
                  dark mode anytime.
                </p>
              </div>
            </div>

            <div className="lg:col-span-6 flex">
              <div className="w-full rounded-2xl overflow-hidden border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F1F5F9] dark:bg-[#1E293B] min-h-[300px]">
                {heroImgFailed ? (
                  <div className="h-full w-full flex flex-col items-center justify-center p-10 text-center bg-gradient-to-br from-[#F0FDFA] to-[#E2E8F0] dark:from-[#0F172A] dark:to-[#134E4A]/40">
                    <Code2 className="h-10 w-10 text-[#0F766E] dark:text-[#2DD4BF] mb-3" />
                    <p className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                      Focused workspace for CS teams
                    </p>
                  </div>
                ) : (
                  <img
                    src={HERO_IMAGE}
                    alt="Computer science student working on code and architecture diagrams at a sunlit desk"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgFailed(true)}
                    className="w-full h-full object-cover lg:h-full"
                  />
                )}
              </div>
            </div>
          </div>

          {/* 4-column feature strip below split */}
          <div
            id="features"
            className="mt-16 pt-10 border-t border-[#E2E8F0] dark:border-[#1E293B] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8"
          >
            <div>
              <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                01. Task & lab tracking
              </h2>
              <p className="text-sm text-[#64748B] dark:text-[#94A3B8] mt-1.5 leading-relaxed">
                Separate personal assignments from assigned team deliverables with automatic overdue
                calculation and discussion threads.
              </p>
            </div>
            <div>
              <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                02. Role-based teams
              </h2>
              <p className="text-sm text-[#64748B] dark:text-[#94A3B8] mt-1.5 leading-relaxed">
                Invite classmates or club leads with secure tokens. Admins assign tasks and manage
                roles while members update progress.
              </p>
            </div>
            <div>
              <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                03. Automatic progress
              </h2>
              <p className="text-sm text-[#64748B] dark:text-[#94A3B8] mt-1.5 leading-relaxed">
                Group tasks under capstone or hackathon projects to see real completion percentages
                and unified month, week, and day calendars.
              </p>
            </div>
            <div>
              <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                04. Email & in-app alerts
              </h2>
              <p className="text-sm text-[#64748B] dark:text-[#94A3B8] mt-1.5 leading-relaxed">
                Notify teammates by email and in-app whenever tasks are assigned, statuses change,
                invitations arrive, or deadlines approach.
              </p>
            </div>
          </div>
        </section>

        {/* CS Workflows section */}
        <section
          id="workflows"
          className="border-t border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0F172A]/60"
        >
          <div className="max-w-6xl mx-auto px-6 py-16 md:py-20 space-y-12">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              <div className="lg:col-span-5 space-y-3">
                <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
                  Designed around how CS students actually build.
                </h2>
                <p className="text-sm sm:text-base text-[#475569] dark:text-[#CBD5E1] leading-relaxed">
                  From solo DSA and systems assignments to 4-person final-year capstones and coding
                  club events, every view stays fast, uncluttered, and easy to scan during late
                  debugging sessions.
                </p>
              </div>
              <div className="lg:col-span-7">
                <div className="rounded-2xl overflow-hidden border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F1F5F9] dark:bg-[#1E293B] aspect-[16/9]">
                  {teamImgFailed ? (
                    <div className="h-full w-full flex items-center justify-center text-sm text-[#64748B] dark:text-[#94A3B8]">
                      Student project collaboration
                    </div>
                  ) : (
                    <img
                      src={TEAM_IMAGE}
                      alt="Three computer science students reviewing software project plans together"
                      referrerPolicy="no-referrer"
                      onError={() => setTeamImgFailed(true)}
                      className="w-full h-full object-cover"
                    />
                  )}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-4">
              {[
                {
                  title: 'Semester coursework',
                  desc: 'Track OS lab reports, DBMS ER diagrams, and compiler milestones with configurable 24-hour and 1-hour deadline alerts.',
                },
                {
                  title: 'Hackathon sprints',
                  desc: 'Create a squad, invite teammates by email, split frontend/backend/pitch tasks, and track submission readiness live.',
                },
                {
                  title: 'College tech clubs',
                  desc: 'Keep workshops, sponsor outreach, and event schedules visible to members while admins manage approvals and roles.',
                },
              ].map((item) => (
                <div
                  key={item.title}
                  className="rounded-xl border border-[#E2E8F0] dark:border-[#1E293B] bg-[#F8FAFC] dark:bg-[#111827] p-6"
                >
                  <h3 className="text-base font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                    {item.title}
                  </h3>
                  <p className="text-sm text-[#475569] dark:text-[#94A3B8] mt-2 leading-relaxed">
                    {item.desc}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Bottom CTA band */}
        <section className="max-w-6xl mx-auto px-6 py-16">
          <div className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#111827] p-8 sm:p-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
            <div>
              <h2 className="font-display text-xl sm:text-2xl font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                Ready to organise your semester?
              </h2>
              <p className="text-sm text-[#64748B] dark:text-[#94A3B8] mt-1">
                Sign in with your Google account and start managing tasks and teams in seconds.
              </p>
            </div>
            <Button onClick={handleSignIn} disabled={busy}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              Continue with Google
            </Button>
          </div>
        </section>
      </main>

      <Footer onOpenAdmin={onOpenAdmin} />
    </div>
  );
}
