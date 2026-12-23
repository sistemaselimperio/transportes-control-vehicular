import { LockKeyhole, Route, Truck, Users, Wallet, type LucideIcon } from "lucide-react";
import type { Metadata } from "next";
import { Fraunces, Playfair_Display } from "next/font/google";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { SantaHat, Snowfall } from "@/components/app/christmas-decor";
import { LoginBackgroundVideo } from "@/components/app/login-background-video";
import { LoginForm } from "@/components/app/login-form";
import { getRequestSession } from "@/lib/session";

export const metadata: Metadata = {
  title: "Iniciar sesión",
};

// A serif with weight and warmth for the name and the titles: established, not loud.
const display = Fraunces({ subsets: ["latin"], weight: ["500", "600"], style: ["normal", "italic"], variable: "--font-display" });

// An italic display serif with high contrast, only for the greeting on the sign-in card.
const greeting = Playfair_Display({ subsets: ["latin"], weight: ["700"], style: ["italic"], variable: "--font-greeting" });

/** The areas the platform covers. */
const AREAS: readonly { name: string; icon: LucideIcon }[] = [
  { name: "Transporte", icon: Truck },
  { name: "Logística ganadera", icon: Route },
  { name: "Caja", icon: Wallet },
  { name: "Personal", icon: Users },
];

// The background footage is public domain, so it needs no credit on the page. Its source, kept for the record:
// "Animals (20220522-FPAC-KLS-0007)", USDA, https://commons.wikimedia.org/w/index.php?curid=186381743

/**
 * The pasture is the stage: the cattle fill the screen under a lighter night blue, and the group's name is set huge
 * across its whole foot, like a sign over the field. The company's words sit above the name on the left and the
 * sign-in stands in a solid blue panel on the right. On a phone the name comes first and the panel follows.
 * The page prerenders; only the session check reads the request, so it streams in behind a boundary
 * (cacheComponents requires it). A signed-in visitor is sent on to the app.
 */
export default function LoginPage({ searchParams }: { searchParams: Promise<{ sig?: string }> }) {
  return (
    <main className={`${display.variable} ${greeting.variable} relative isolate flex min-h-dvh flex-1 flex-col overflow-hidden bg-[#081f42] text-white`}>
      <Suspense fallback={null}>
        <RedirectIfSignedIn searchParams={searchParams} />
      </Suspense>
      <LoginBackgroundVideo
        tintClassName="bg-[linear-gradient(90deg,rgb(8_31_66/0.85)_0%,rgb(8_31_66/0.55)_50%,rgb(8_31_66/0.35)_100%)]"
        controlClassName="top-6 left-1/2 -translate-x-1/2 max-lg:left-auto max-lg:right-5 max-lg:translate-x-0"
      >
        <Snowfall />
      </LoginBackgroundVideo>

      <header className="relative z-10 flex items-center justify-between gap-4 px-6 pt-6 sm:px-10 lg:px-14 lg:pt-8">
        <div className="relative flex items-center gap-3">
          <Emblem className="h-12 w-auto" />
          <p className="leading-tight max-lg:hidden">
            <span className="block text-lg font-semibold">Grupo Imperio</span>
            <span className="block text-base text-white/80">Comercializadora · Transportes</span>
          </p>
        </div>
      </header>

      <div className="relative z-10 flex flex-1 flex-col gap-8 px-6 pt-4 pb-10 max-lg:order-2 sm:px-10 lg:grid lg:grid-cols-[minmax(0,1fr)_26rem] lg:items-center lg:gap-16 lg:px-14 lg:pt-0 lg:pb-10">
        {/* The company's words, then the name across the foot (on a phone, the name first). */}
        <div className="flex flex-col gap-5 lg:self-center">
          <h1 className="font-[family-name:var(--font-display)] text-[clamp(3rem,13vw,5rem)] leading-[0.92] font-semibold tracking-[-0.035em] lg:text-[clamp(5rem,8vw,8.5rem)] motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-8 motion-safe:fill-mode-backwards motion-safe:duration-1000">
            Grupo
            <br />
            Imperio
          </h1>
          <p className="font-[family-name:var(--font-display)] text-2xl leading-snug font-medium text-[#efe11e] italic sm:text-3xl lg:text-4xl motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-4 motion-safe:delay-150 motion-safe:fill-mode-backwards motion-safe:duration-500">
            Cada vez más cerca del campo.
          </p>
          <p className="hidden max-w-xl text-lg leading-relaxed sm:block motion-safe:animate-in motion-safe:fade-in-0 motion-safe:delay-200 motion-safe:fill-mode-backwards motion-safe:duration-500">
            Acompañamos al productor boyacense con compromiso, cercanía y confianza, trabajando cada día para que el campo
            crezca con nosotros.
          </p>
          <ul aria-label="Áreas de la plataforma" className="hidden flex-wrap gap-x-7 gap-y-3 sm:flex">
            {AREAS.map(({ name, icon: Icon }) => (
              <li key={name} className="flex items-center gap-2.5 text-base font-medium">
                <Icon aria-hidden className="size-4.5 text-[#efe11e]" strokeWidth={2} />
                {name}
              </li>
            ))}
          </ul>
        </div>

        {/* The sign-in: a white card that stands out of the picture, the emblem set into its top edge. */}
        <section
          aria-labelledby="login-title"
          className="login-theme relative mt-8 w-full overflow-visible rounded-3xl bg-white text-foreground shadow-[0_30px_60px_-20px_rgb(4_16_40/0.6)] max-lg:order-2 max-lg:max-w-md lg:mt-10 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-top-6 motion-safe:delay-100 motion-safe:fill-mode-backwards motion-safe:duration-700"
        >
          <span className="absolute -top-8 left-8 grid size-16 place-items-center rounded-2xl bg-[#113d7c] ring-4 ring-white">
            <Emblem className="h-9 w-auto text-white" />
          </span>
          <SantaHat className="absolute -top-14 left-3 w-12 -rotate-[18deg]" />
          <div className="px-8 pt-14 pb-8">
            <h2 id="login-title" className="font-[family-name:var(--font-greeting)] text-[2.75rem] leading-tight font-bold tracking-[-0.01em] text-[#113d7c] italic">
              Bienvenido
            </h2>
            <p className="mt-2 mb-7 text-base text-muted-foreground">Ingresa con el usuario y la contraseña que se te asignó.</p>
            <LoginForm />
          </div>
          <p className="flex items-center gap-2 rounded-b-3xl bg-[#53910c] px-8 py-3.5 text-sm font-medium text-white">
            <LockKeyhole aria-hidden className="size-4 shrink-0" />
            Solo personal autorizado.
          </p>
        </section>
      </div>

      <footer className="relative z-10 flex max-lg:order-3 flex-wrap items-center justify-between gap-x-6 gap-y-1 bg-[#081f42] px-6 py-3 text-[0.8125rem] text-white/75 sm:px-10 lg:px-14">
        <p>Chiquinquirá, Boyacá</p>
        <p>Comercializadora El Imperio · Transportes El Imperio</p>
      </footer>
    </main>
  );
}

/** An app authorization (signed query) may ask a signed-in user to sign in again: she stays on the form. */
async function RedirectIfSignedIn({ searchParams }: { searchParams: Promise<{ sig?: string }> }) {
  const session = await getRequestSession();
  if (session && !(await searchParams).sig) redirect("/");
  return null;
}

/** The group's emblem, the three white columns between two bars of the Comercializadora El Imperio logo. */
function Emblem({ className }: { className?: string }) {
  const column = (c: number) =>
    [[c - 47, 48], [c + 47, 48], [c + 10, 536], [c + 47, 1024], [c - 47, 1024], [c - 10, 536]].map((p) => p.join(",")).join(" ");
  return (
    <svg aria-hidden focusable="false" viewBox="0 0 614 1072" fill="currentColor" className={className}>
      <rect width="614" height="48" />
      <rect y="1024" width="614" height="48" />
      {[160, 307, 454].map((c) => (
        <polygon key={c} points={column(c)} />
      ))}
    </svg>
  );
}
