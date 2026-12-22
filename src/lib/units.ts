import type { SheetUnit, Unit } from '../../shared/types';

export const MM_PER_INCH = 25.4;
export const MM_PER_FOOT = 304.8;
export const PT_PER_MM = 72 / MM_PER_INCH;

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

export function roundNum(value: number, decimals = 2): number {
  const f = 10 ** decimals;
  return Math.round(value * f) / f;
}

export function formatFromMm(mm: number, unit: SheetUnit): string {
  if (unit === 'ft') {
    return `${roundNum(mmToFt(mm), 2)} ft`;
  }
  if (unit === 'in') {
    return `${roundNum(mmToIn(mm), 2)} in`;
  }
  return `${roundNum(mm, 1)} mm`;
}

export function toDisplayUnit(mm: number, unit: Unit | SheetUnit): number {
  if (unit === 'ft') return roundNum(mmToFt(mm), 3);
  return unit === 'in' ? roundNum(mmToIn(mm), 3) : roundNum(mm, 2);
}

export function fromDisplayUnit(value: number, unit: Unit | SheetUnit): number {
  if (unit === 'ft') return roundNum(ftToMm(value), 3);
  return unit === 'in' ? roundNum(inToMm(value), 3) : roundNum(value, 3);
}
