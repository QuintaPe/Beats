const moneyFormatters = new Map<string, Intl.NumberFormat>();

/** Céntimos → importe en español («29,99 €»). Lo usan la web, los correos, el contrato PDF y las imágenes para redes. */
export function formatMoney(cents: number, currency = 'eur'): string {
  const cur = currency.toUpperCase();
  let f = moneyFormatters.get(cur);
  if (!f) {
    f = new Intl.NumberFormat('es-ES', { style: 'currency', currency: cur });
    moneyFormatters.set(cur, f);
  }
  return f.format(cents / 100);
}
