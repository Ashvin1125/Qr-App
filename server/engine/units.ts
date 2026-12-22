export const MM_PER_INCH = 25.4;
export const MM_PER_FOOT = 304.8;
export const PT_PER_INCH = 72;
export const PT_PER_MM = PT_PER_INCH / MM_PER_INCH;

export function mmToIn(mm: number): number {
  return mm / MM_PER_INCH;
}

export function inToMm(inches: number): number {
  return inches * MM_PER_INCH;
}

export function mmToFt(mm: number): number {
  return mm / MM_PER_FOOT;
}

export function ftToMm(feet: number): number {
  return feet * MM_PER_FOOT;
}

export function mmToPt(mm: number): number {
  return mm * PT_PER_MM;
}

export function mmToPx(mm: number, dpi: number): number {
  return (mm / MM_PER_INCH) * dpi;
}

export function roundMm(value: number, decimals = 3): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}
