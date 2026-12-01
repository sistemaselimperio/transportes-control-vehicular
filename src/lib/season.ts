/**
 * Christmas season: Dec 1 through Jan 6 (inclusive) on the Bogota calendar. Pages prerender, so it is
 * decided in the browser by the inline head script below (never at render time) and exposed as
 * `data-season="christmas"` on <html>; every decoration is hidden by CSS unless that attribute is set.
 */
export const SEASON_TIME_ZONE = "America/Bogota";

/** True from Dec 1 00:00 through Jan 6 23:59 Bogota time. */
export function isChristmasSeason(date: Date): boolean {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: SEASON_TIME_ZONE,
    month: "numeric",
    day: "numeric",
  }).formatToParts(date);
  const month = Number(parts.find((p) => p.type === "month")?.value);
  const day = Number(parts.find((p) => p.type === "day")?.value);
  return month === 12 || (month === 1 && day <= 6);
}

/**
 * Inline <head> script: same rule as `isChristmasSeason`, applied before the first paint. A browser
 * without Intl time zone support, or any other failure, simply leaves the page undecorated.
 */
export const SEASON_INIT_SCRIPT = `try{var p=new Intl.DateTimeFormat("en-US",{timeZone:${JSON.stringify(SEASON_TIME_ZONE)},month:"numeric",day:"numeric"}).formatToParts(new Date()),m=0,d=0;p.forEach(function(x){if(x.type==="month")m=+x.value;if(x.type==="day")d=+x.value});if(m===12||(m===1&&d<=6))document.documentElement.dataset.season="christmas"}catch(e){}`;

/** How far (px) the sidebar garland's right run hangs over the main content; the bottom scene starts past it. */
export const GARLAND_OVERHANG_PX = 16;
