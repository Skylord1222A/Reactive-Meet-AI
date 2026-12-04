export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Validates one CSV row object with required name/email fields.
 * Trims whitespace and returns structured, human-readable errors.
 */
export function validateRow(row) {
  const errors = [];
  const value = {};

  for (const field of ["name", "email"]) {
    const raw = row[field];
    if (typeof raw !== "string" || raw.trim() === "") {
      errors.push(`${field} is required`);
      continue;
    }
    value[field] = raw.trim();
  }

  if (value.email !== undefined && !EMAIL_RE.test(value.email)) {
    errors.push("email is invalid");
  }

  return { ok: errors.length === 0, errors, value };
}
