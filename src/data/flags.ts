/** 4:3 SVG flag for an ISO 3166-1 alpha-2 code. '' when the code is unknown or malformed. */
export function flagUrl(iso2: string): string {
  return /^[a-z]{2}$/i.test(iso2) ? `${import.meta.env.BASE_URL}flags/${iso2.toLowerCase()}.svg` : '';
}
