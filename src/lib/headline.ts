const headlineBySegment = {
  "": "",
  "the-quintuplapus": ": The Quintuplapus",
  poems: ": Poetry",
  "web-experience": ": Web",
  "lego-mocs": ": Lego Mocs",
  "the-cloud-magician": ": The Cloud Magician",
} as const;

export const headlineForPathname = (pathname: string): string => {
  const segment = pathname.split("/")[1] ?? "";
  return segment in headlineBySegment
    ? headlineBySegment[segment as keyof typeof headlineBySegment]
    : "";
};
