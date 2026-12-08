// Flete: precio hasta 1 kg + kg adicional (o fracción) + frágil + embalaje + domicilio. Todo en céntimos.

export const PACKAGING = ['propio', 'caja', 'sobre'];
export const DELIVERY = ['agencia', 'domicilio'];

export function extraKg(weightG) {
  return weightG > 1000 ? Math.ceil((weightG - 1000) / 1000) : 0;
}

export function quote({ tariff, weightG, packaging = 'propio', fragile = false, deliveryType = 'agencia', settings }) {
  if (!tariff) throw new Error('Esta ruta no tiene tarifa; pide a administración que la registre.');
  if (!Number.isInteger(weightG) || weightG <= 0) throw new Error('El peso debe ser mayor que 0.');
  if (!PACKAGING.includes(packaging)) throw new Error('Embalaje no válido.');
  if (!DELIVERY.includes(deliveryType)) throw new Error('Tipo de entrega no válido.');
  const base = tariff.base_cents;
  const extra = extraKg(weightG) * tariff.per_kg_cents;
  const pack = packaging === 'caja' ? +settings.box_cents : packaging === 'sobre' ? +settings.envelope_cents : 0;
  const frag = fragile ? tariff.fragile_cents : 0;
  const home = deliveryType === 'domicilio' ? +settings.home_cents : 0;
  return {
    base_cents: base,
    extra_cents: extra,
    packaging_cents: pack,
    fragile_cents: frag,
    home_cents: home,
    total_cents: base + extra + pack + frag + home,
  };
}
