"use client";

import { AlertCircle, ArrowRight, Eye, EyeOff, KeyRound, Loader2, UserRound } from "lucide-react";
import { useState, type FormEvent, type KeyboardEvent } from "react";
import { authClient } from "@/lib/auth-client";
import { signInErrorMessage } from "@/lib/sign-in-error";

// A field whose label sits inside it and rises to the top edge once the field is focused or filled. The placeholder
// is a single space so `:placeholder-shown` tells an empty field from a filled one.
const FIELD =
  "peer h-15 w-full rounded-xl border-2 border-transparent bg-[#eef2f8] pt-5 pl-12 text-base text-foreground outline-none transition-[background-color,border-color,box-shadow] placeholder:text-transparent hover:bg-[#e6ecf5] focus:border-[#113d7c] focus:bg-white focus:shadow-[0_0_0_4px_rgb(17_61_124/0.12)] aria-[invalid=true]:border-danger";
const FLOATING_LABEL =
  "pointer-events-none absolute top-1/2 left-12 -translate-y-1/2 text-base text-muted-foreground transition-all duration-150 peer-focus:top-4 peer-focus:text-xs peer-focus:font-semibold peer-focus:text-[#113d7c] peer-[:not(:placeholder-shown)]:top-4 peer-[:not(:placeholder-shown)]:text-xs peer-[:not(:placeholder-shown)]:font-semibold";
const FIELD_ICON =
  "pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted-foreground transition-colors peer-focus:text-[#113d7c]";

export function LoginForm() {
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [capsLock, setCapsLock] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setPending(true);
    const form = new FormData(event.currentTarget);
    const { data, error } = await authClient.signIn.username({
      username: String(form.get("username") ?? ""),
      password: String(form.get("password") ?? ""),
      rememberMe: form.get("remember") === "on",
    });
    if (error) {
      setPending(false);
      setError(signInErrorMessage(error));
      return;
    }
    // Signing in from an app authorization (/login?…&sig=…): the client is already following the redirect
    // back to it.
    if (data && "redirect" in data && data.redirect) return;
    // A full load, not a client navigation: nothing the router kept in memory from a previous
    // session (another user's screens, a stuck "signing out" button) survives into this one.
    // The button stays busy until the new page replaces this one.
    window.location.replace("/");
  }

  function trackCapsLock(event: KeyboardEvent<HTMLInputElement>) {
    setCapsLock(event.getModifierState("CapsLock"));
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col">
      <div className="flex flex-col gap-3.5">
        <div className="relative">
          <input
            id="username"
            className={FIELD}
            name="username"
            placeholder=" "
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            aria-invalid={error ? true : undefined}
            required
          />
          <UserRound aria-hidden className={FIELD_ICON} />
          <label htmlFor="username" className={FLOATING_LABEL}>
            Usuario
          </label>
        </div>

        <div>
          <div className="relative">
            <input
              id="password"
              className={`${FIELD} pr-13`}
              name="password"
              placeholder=" "
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              aria-invalid={error ? true : undefined}
              aria-describedby={capsLock ? "caps-lock" : undefined}
              onKeyUp={trackCapsLock}
              onKeyDown={trackCapsLock}
              onBlur={() => setCapsLock(false)}
              required
            />
            <KeyRound aria-hidden className={FIELD_ICON} />
            <label htmlFor="password" className={FLOATING_LABEL}>
              Contraseña
            </label>
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
              aria-pressed={showPassword}
              className="absolute top-1/2 right-2 grid size-11 -translate-y-1/2 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-[#113d7c]/8 hover:text-[#113d7c] focus-visible:outline-2 focus-visible:outline-ring"
            >
              {showPassword ? <EyeOff className="size-5" /> : <Eye className="size-5" />}
            </button>
          </div>
          {capsLock ? (
            <p id="caps-lock" className="mt-1.5 text-sm font-medium text-warn-foreground">
              Tienes activadas las mayúsculas.
            </p>
          ) : null}
        </div>
      </div>

      {/* Keep signed in, as a switch. */}
      <label className="mt-4 flex min-h-11 cursor-pointer items-center gap-3 text-sm text-muted-foreground select-none">
        <span className="relative inline-flex shrink-0">
          <input type="checkbox" name="remember" defaultChecked className="peer sr-only" />
          <span
            aria-hidden
            className="h-6 w-11 rounded-full bg-[#cfd8e6] transition-colors peer-checked:bg-[#53910c] peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring"
          />
          <span
            aria-hidden
            className="absolute top-1 left-1 size-4 rounded-full bg-white shadow-sm transition-transform peer-checked:translate-x-5"
          />
        </span>
        Mantener la sesión iniciada en este equipo
      </label>

      {error ? (
        <p role="alert" className="mt-3 flex items-center gap-2.5 rounded-xl bg-danger px-4 py-3 text-sm font-medium text-danger-foreground">
          <AlertCircle aria-hidden className="size-4.5 shrink-0" />
          {error}
        </p>
      ) : null}

      <button
        type="submit"
        disabled={pending}
        className="group relative mt-6 flex h-14 cursor-pointer items-center justify-center overflow-hidden rounded-xl bg-plate text-base font-semibold text-plate-foreground transition-[background-color,transform] hover:bg-plate/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-70"
      >
        {pending ? "Ingresando…" : "Ingresar"}
        <span
          aria-hidden
          className="absolute top-1/2 right-2 grid size-10 -translate-y-1/2 place-items-center rounded-lg text-[#FFFFFF] transition-transform group-hover:translate-x-0.5 group-disabled:translate-x-0"
        >
          {pending ? <Loader2 className="size-4.5 animate-spin motion-reduce:animate-none" /> : <ArrowRight className="size-4.5" />}
        </span>
      </button>
    </form>
  );
}
