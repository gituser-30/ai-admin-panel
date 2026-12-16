export const BRAND = {
  name: 'NKTT Website Manager',
  short: 'NKTT',
  tagline: 'Manage the college website',
  logo: '/nktt-logo.webp',
  logoAlt: 'NKTT College logo'
};

export function pageTitle(title) {
  return title ? `${title} | ${BRAND.short} Website Manager` : BRAND.name;
}
