export type StudentGeography = {
  country_code: string | null;
  region_code: string | null;
  city: string | null;
  postal_code: string | null;
};

function normalizeValue(value: string | null, maxLength: number): string | null {
  const normalized = value?.trim();
  // PostgreSQL VARCHAR limits count characters, rather than UTF-16 code units.
  if (!normalized || Array.from(normalized).length > maxLength ||
      /[\u0000-\u001f\u007f-\u009f]/.test(normalized)) return null;
  return normalized;
}

export function readStudentGeography(requestHeaders: Pick<Headers, "get">): StudentGeography {
  const country = normalizeValue(requestHeaders.get("x-vercel-ip-country"), 2);
  const region = normalizeValue(requestHeaders.get("x-vercel-ip-country-region"), 3);
  const postalCode = normalizeValue(requestHeaders.get("x-vercel-ip-postal-code"), 12);
  let city: string | null = null;
  try {
    const value = requestHeaders.get("x-vercel-ip-city");
    city = value === null ? null : normalizeValue(decodeURIComponent(value), 50);
  } catch {
    // A malformed escape makes only the city unavailable; other headers remain usable.
  }
  return {
    country_code: country && /^[A-Z]{2}$/i.test(country) ? country.toUpperCase() : null,
    region_code: region && /^[A-Z0-9]{1,3}$/i.test(region) ? region.toUpperCase() : null,
    city,
    postal_code: postalCode && /^[A-Za-z0-9 -]+$/.test(postalCode) ? postalCode : null,
  };
}

export function getStudentGeography(student: StudentGeography): StudentGeography {
  // Select these fields explicitly so structured log details cannot include a Student Key.
  return {
    country_code: student.country_code,
    region_code: student.region_code,
    city: student.city,
    postal_code: student.postal_code,
  };
}

export function hasStudentGeography(geography: StudentGeography): boolean {
  return Object.values(geography).some((value) => value !== null);
}

export function isSameStudentGeography(oldGeography: StudentGeography, newGeography: StudentGeography): boolean {
  return oldGeography.country_code === newGeography.country_code &&
    oldGeography.region_code === newGeography.region_code &&
    oldGeography.city === newGeography.city &&
    oldGeography.postal_code === newGeography.postal_code;
}

export function mergeStudentGeography(stored: StudentGeography, incoming: StudentGeography): StudentGeography {
  // Filling an unknown parent does not prove its stored children are inconsistent.
  const countryChanged = stored.country_code !== null && incoming.country_code !== null &&
    incoming.country_code !== stored.country_code;
  const regionChanged = stored.region_code !== null && incoming.region_code !== null &&
    incoming.region_code !== stored.region_code;
  const cityChanged = stored.city !== null && incoming.city !== null && incoming.city !== stored.city;
  return {
    country_code: incoming.country_code ?? stored.country_code,
    region_code: incoming.region_code ?? (countryChanged ? null : stored.region_code),
    city: incoming.city ?? (countryChanged || regionChanged ? null : stored.city),
    postal_code: incoming.postal_code ?? (countryChanged || regionChanged || cityChanged ? null : stored.postal_code),
  };
}
