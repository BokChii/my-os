/** Calendar dates use the device's local time, never a UTC ISO slice. */
export function localDate(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T12:00:00`);
  return !Number.isNaN(parsed.getTime()) && localDate(parsed) === value;
}

export function addDays(value: string, days: number): string {
  const date = new Date(`${value}T12:00:00`);
  date.setDate(date.getDate() + days);
  return localDate(date);
}

export function weekRange(offset = 0, today = localDate()) {
  const date = new Date(`${today}T12:00:00`);
  const start = addDays(today, -((date.getDay() + 6) % 7) + offset * 7);
  return { start, end: addDays(start, 6) };
}
