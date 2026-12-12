// Dinero: siempre en centavos (enteros) por dentro; en pesos solo al mostrar.

const formatoPesos = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", maximumFractionDigits: 2 });

/** 129900 → "$1,299"; 49990 → "$499.90" (sin ".00" cuando es exacto). */
export function pesos(centavos: number): string {
  const texto = formatoPesos.format(centavos / 100);
  return centavos % 100 === 0 ? texto.replace(/\.00$/, "") : texto;
}
