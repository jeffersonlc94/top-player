export function normalizeMac(value: unknown) {
  if (typeof value !== "string") return "";
  const mac = value.trim().replace(/[:-]/g, "").toLowerCase();
  return /^[0-9a-f]{12}$/.test(mac) && mac !== "000000000000" ? mac : "";
}
