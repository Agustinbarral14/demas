// Fuente: https://www.argentina.gob.ar/feriados
// Calendarios oficiales 2025 y 2026. Se excluyen fechas de aplicación local o religiosa específica.
const holidays = new Set([
 '2025-01-01', '2025-03-03', '2025-03-04', '2025-03-24', '2025-04-02', '2025-04-18', '2025-05-01', '2025-05-25', '2025-06-16', '2025-06-20', '2025-07-09', '2025-08-17', '2025-10-10', '2025-11-24', '2025-12-08', '2025-12-25',
 '2026-01-01', '2026-02-16', '2026-02-17', '2026-03-24', '2026-04-02', '2026-04-03', '2026-05-01', '2026-05-25', '2026-06-15', '2026-06-20', '2026-07-09', '2026-08-17', '2026-10-12', '2026-11-09', '2026-11-23', '2026-12-08', '2026-12-25',
]);
const paidNonworkingDays = new Set([
 '2025-04-17', '2025-05-02', '2025-08-15', '2025-11-21',
 '2026-03-23', '2026-07-10', '2026-12-07',
]);

// Jornadas de 09:00 a 13:00 que la empresa paga completas cada diciembre.
const companyNonworkingDates = new Set(['12-24', '12-31']);

export const NONWORKING_START = 9 * 60;
export const NONWORKING_END = 13 * 60;

export function holidayType(date) {
 if (holidays.has(date)) return 'holiday';
 if (paidNonworkingDays.has(date) || companyNonworkingDates.has(date.slice(5))) return 'nonworking';
 return null;
}

export function hasHolidayCalendar(month) {
 return ['2025', '2026'].includes(month.slice(0, 4));
}
