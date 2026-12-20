export const savedDestination = (redirectTo: string, fallback: string) => {
  const target =
    redirectTo.startsWith("/") &&
    !redirectTo.startsWith("//") &&
    !redirectTo.startsWith("/\\")
      ? redirectTo
      : fallback;

  return `${target}${target.includes("?") ? "&" : "?"}saved=1`;
};
