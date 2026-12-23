/**
 * The login form message for a failed sign-in. During an app authorization the page query is signed and only
 * valid for a few minutes: once it expires the server answers `invalid_signature`, whatever the credentials.
 */
export function signInErrorMessage(error: { error?: unknown; code?: unknown; status?: number }): string {
  if (error.error === "invalid_signature" || error.code === "invalid_signature") {
    return "La solicitud de conexión venció. Vuelve a iniciar la conexión desde tu aplicación (Claude, Satia u otra).";
  }
  return "Usuario o contraseña incorrectos.";
}
