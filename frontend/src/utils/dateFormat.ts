const TIME_ZONE = 'America/La_Paz';

const shortDateFormatter = new Intl.DateTimeFormat('es-BO', {
  timeZone: TIME_ZONE,
  day: '2-digit',
  month: 'short',
  year: 'numeric'
});

const dateTimeFormatter = new Intl.DateTimeFormat('es-BO', {
  timeZone: TIME_ZONE,
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false
});

const dayMonthFormatter = new Intl.DateTimeFormat('es-BO', {
  timeZone: TIME_ZONE,
  day: '2-digit',
  month: '2-digit'
});

const safeParseDate = (value: unknown): Date | null => {
  if (value === null || value === undefined || value === '') return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  if (typeof value === 'number') {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return null;
    // Evitar desfase de 1 día en cadenas YYYY-MM-DD interpretadas como UTC 00:00
    const dateOnlyMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
    if (dateOnlyMatch) {
      const year = Number(dateOnlyMatch[1]);
      const month = Number(dateOnlyMatch[2]);
      const day = Number(dateOnlyMatch[3]);
      const localMidday = new Date(year, month - 1, day, 12, 0, 0);
      return Number.isNaN(localMidday.getTime()) ? null : localMidday;
    }
    const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(trimmed)
      ? trimmed.replace(' ', 'T')
      : trimmed;
    const d = new Date(normalized);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
};

export const formatDateShort = (value: unknown, fallback = 'Sin fecha'): string => {
  const date = safeParseDate(value);
  if (!date) return fallback;
  return shortDateFormatter.format(date).replace(/\./g, '');
};

export const formatDateTime = (value: unknown, fallback = 'Sin fecha'): string => {
  const date = safeParseDate(value);
  if (!date) return fallback;
  return dateTimeFormatter.format(date).replace(/\./g, '');
};

export const formatDayMonth = (value: unknown, fallback = ''): string => {
  const date = safeParseDate(value);
  if (!date) return fallback;
  return dayMonthFormatter.format(date);
};
