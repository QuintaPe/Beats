export const nowIso = () => new Date().toISOString();
export const addMs = (ms: number, from = new Date()) => new Date(from.getTime() + ms).toISOString();
export const addMinutes = (minutes: number, from = new Date()) => addMs(minutes * 60_000, from);
export const addHours = (hours: number, from = new Date()) => addMs(hours * 3_600_000, from);
export const addDays = (days: number, from = new Date()) => addMs(days * 86_400_000, from);
export const todayUtc = () => new Date().toISOString().slice(0, 10);
