/** The part of the Network Information API this app reads; Safari and Firefox do not provide it. */
export type ConnectionInfo = { saveData?: boolean; effectiveType?: string };

/**
 * Whether to skip decorative downloads: the user asked to save data, or the connection is 2G. Unknown counts as fine.
 * `downlink` and "3g" are left out on purpose: the distance to the server skews both, so a good connection looks slow.
 */
export function shouldSaveBandwidth(connection: ConnectionInfo | undefined): boolean {
  if (!connection) return false;
  return connection.saveData === true || connection.effectiveType === "2g" || connection.effectiveType === "slow-2g";
}
