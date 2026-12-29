/**
 * The consent page message for a failed answer. The page query is signed and only valid for a few minutes: once it
 * expires the server answers `invalid_signature`. Any other failure shows its code, so it can be diagnosed.
 */
export function consentErrorMessage(error: { error?: unknown; code?: unknown; status?: number }): string {
  if (error.error === "invalid_signature" || error.code === "invalid_signature") {
    return "La solicitud de conexión venció. Vuelve a iniciar la conexión desde tu aplicación (Claude, Satia u otra).";
  }
  const base = "No se pudo completar la autorización. Vuelve a conectar la aplicación.";
  const detail = typeof error.error === "string" ? error.error : typeof error.code === "string" ? error.code : error.status;
  return detail === undefined ? base : `${base} (${detail})`;
}
