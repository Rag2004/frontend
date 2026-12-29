/** Whole rupees with Indian grouping and the sign before the symbol: -₹1,85,026. */
export function formatInr(value) {
  const rounded = Math.round(value);
  return `${rounded < 0 ? '-' : ''}₹${Math.abs(rounded).toLocaleString('en-IN')}`;
}
