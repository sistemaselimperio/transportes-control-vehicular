"use client";

import { Pause, Play } from "lucide-react";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import pastureStill from "../../../public/login/pasture-poster.webp";

/**
 * The login's moving background: Holstein cattle on pasture under a wash of the brand blue, stronger on the side
 * where the text sits. It loops muted, can be paused (anything that moves on its own for more than five seconds must
 * be), stops while the tab is hidden, and shows only its still frame when the system asks for reduced motion.
 */
/**
 * `controlClassName` places the pause button, which sits on whatever positioned box holds the video; `mediaClassName`
 * shapes the picture (a clip, a radius) and `tintClassName` replaces the blue wash over it.
 */
export function LoginBackgroundVideo({
  controlClassName = "top-6 right-5 sm:right-10 lg:top-10 lg:right-14",
  mediaClassName = "",
  tintClassName = "bg-[linear-gradient(100deg,#0d3166_0%,rgb(13_49_102/0.9)_45%,rgb(17_61_124/0.62)_100%)]",
}: {
  controlClassName?: string;
  mediaClassName?: string;
  tintClassName?: string;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const onVisibility = () => {
      const el = video.current;
      if (!el) return;
      if (document.hidden) el.pause();
      else if (!paused) void el.play().catch(() => undefined);
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [paused]);

  function toggle() {
    const el = video.current;
    if (!el) return;
    if (el.paused) {
      void el.play().catch(() => undefined);
      setPaused(false);
    } else {
      el.pause();
      setPaused(true);
    }
  }

  return (
    <>
      <div aria-hidden className={`pointer-events-none absolute inset-0 ${mediaClassName}`}>
        <Image src={pastureStill} alt="" fill priority sizes="100vw" className="object-cover" />
        <video
          ref={video}
          autoPlay
          muted
          loop
          playsInline
          preload="auto"
          poster="/login/pasture-poster.webp"
          className="absolute inset-0 size-full object-cover motion-reduce:hidden"
        >
          <source src="/login/pasture.webm" type="video/webm" />
          <source src="/login/pasture.mp4" type="video/mp4" />
        </video>
        <div className={`absolute inset-0 ${tintClassName}`} />
      </div>
      <button
        type="button"
        onClick={toggle}
        aria-label={paused ? "Reproducir el video de fondo" : "Pausar el video de fondo"}
        aria-pressed={paused}
        className={`absolute z-20 grid size-11 place-items-center rounded-full bg-white/15 text-white ring-1 ring-white/30 backdrop-blur-sm transition-colors hover:bg-white/25 focus-visible:ring-2 focus-visible:ring-[#efe11e] focus-visible:outline-none motion-reduce:hidden ${controlClassName}`}
      >
        {paused ? <Play aria-hidden className="size-5" /> : <Pause aria-hidden className="size-5" />}
      </button>
    </>
  );
}
