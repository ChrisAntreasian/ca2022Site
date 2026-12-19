export interface NavLinkData {
  label: string;
  href: string;
  analytics: string;
  activePrefixes: string[];
}

export interface NavColumn {
  title: string;
  links: NavLinkData[];
}

export const homeLink: NavLinkData = {
  label: "Home",
  href: "/",
  analytics: "Home",
  activePrefixes: [],
};

export const webExperienceLink: NavLinkData = {
  label: "Web Experience",
  href: "/web-experience",
  analytics: "Web Experience",
  activePrefixes: [],
};

export const quintuplapusLink: NavLinkData = {
  label: "The Quintuplapus",
  href: "/the-quintuplapus",
  analytics: "The Quintuplapus",
  activePrefixes: [],
};

export const legoMocsLink: NavLinkData = {
  label: "Lego Mocs",
  href: "/lego-mocs",
  analytics: "Lego Mocs",
  activePrefixes: [],
};

export const cloudMagicianLink: NavLinkData = {
  label: "The Cloud Magician",
  href: "/the-cloud-magician",
  analytics: "The Cloud Magician",
  activePrefixes: ["/the-cloud-magician"],
};

export const poemsLink: NavLinkData = {
  label: "Poems",
  href: "/poems",
  analytics: "Poems",
  activePrefixes: [],
};

export const termsOfServiceLink: NavLinkData = {
  label: "Terms of Service",
  href: "/terms-of-service",
  analytics: "Terms of Service",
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
