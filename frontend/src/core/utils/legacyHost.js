// The legacy directory.* hostname predates the other tools: "/" there goes
// straight to the directory, so it has no landing page or home button.
export function isLegacyDirectoryHost() {
  return window.location.hostname.startsWith('directory.');
}
