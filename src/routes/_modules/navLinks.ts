export interface NavLinkData {
  label: string;
  href: string;
  activePrefixes: string[];
}

export interface NavColumn {
  title: string;
  links: NavLinkData[];
}

export const homeLink: NavLinkData = {
  label: "Home",
  href: "/",
  activePrefixes: [],
};

export const webExperienceLink: NavLinkData = {
  label: "Web Experience",
  href: "/web-experience",
  activePrefixes: [],
};

export const quintuplapusLink: NavLinkData = {
  label: "The Quintuplapus",
  href: "/the-quintuplapus",
  activePrefixes: [],
};

export const legoMocsLink: NavLinkData = {
  label: "Lego Mocs",
  href: "/lego-mocs",
  activePrefixes: [],
};

export const cloudMagicianLink: NavLinkData = {
  label: "The Cloud Magician",
  href: "/the-cloud-magician",
  activePrefixes: ["/the-cloud-magician"],
};

export const poemsLink: NavLinkData = {
  label: "Poems",
  href: "/poems",
  activePrefixes: [],
};

export const termsOfServiceLink: NavLinkData = {
  label: "Terms of Service",
  href: "/terms-of-service",
  activePrefixes: [],
};

export const headerNavLinks: NavLinkData[] = [
  homeLink,
  webExperienceLink,
  quintuplapusLink,
  legoMocsLink,
  cloudMagicianLink,
  poemsLink,
];

export const footerNavColumns: NavColumn[] = [
  {
    title: "Works",
    links: [quintuplapusLink, legoMocsLink, cloudMagicianLink],
  },
  { title: "Read", links: [poemsLink, webExperienceLink] },
  { title: "Site", links: [homeLink, termsOfServiceLink] },
];

export const navLinkActive = (link: NavLinkData, pathname: string): boolean =>
  pathname === link.href ||
  link.activePrefixes.some((prefix) => pathname.startsWith(`${prefix}/`));
