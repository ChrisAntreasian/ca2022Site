// A form-controlled redirect target may only send the editor somewhere on this site: a
// protocol-relative or absolute value would turn a save into an open redirect. The join
// rule is generic too - ?saved=1 becomes &saved=1 when the target already carries a query.
export const savedDestination = (redirectTo: string, fallback: string) => {
  const target =
    redirectTo.startsWith("/") &&
    !redirectTo.startsWith("//") &&
    !redirectTo.startsWith("/\\")
      ? redirectTo
      : fallback;

  return `${target}${target.includes("?") ? "&" : "?"}saved=1`;
};
