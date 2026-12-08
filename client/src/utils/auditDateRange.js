function parseLocalDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) throw new RangeError('Audit date filters must use YYYY-MM-DD values.');

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    throw new RangeError('Audit date filter is not a valid calendar date.');
  }
  return date;
}

export function buildAuditDateBounds(from, to) {
  const bounds = {};
  if (from) bounds.from = parseLocalDate(from).toISOString();
  if (to) {
    const end = parseLocalDate(to);
    end.setDate(end.getDate() + 1);
    end.setMilliseconds(end.getMilliseconds() - 1);
    bounds.to = end.toISOString();
  }
  return bounds;
}
