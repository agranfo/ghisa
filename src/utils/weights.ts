import type { CoreLift, LiftKey, MaxRecord, VariantOverride } from '../types';

export function normalizeVariantKey(name: string, variant?: string): string {
  const base = `${name}${variant ? ` ${variant}` : ''}`;
  return base
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function detectLiftFromName(name: string): LiftKey {
  const n = name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  // Avoid false positives on accessory exercises that mention a lift bar/equipment
  if (n.includes('good morning') || n.includes('stacco rumeno') || n.includes('rdl') || n.includes('pressa')) {
    return 'none';
  }
  if (n.includes('panca paralimpica') || n.includes('paralimpica')) {
    return 'panca';
  }
  if (n.includes('squat')) return 'squat';
  if (n.includes('panca') || n.includes('bench')) return 'panca';
  if (n.includes('stacco') || n.includes('deadlift')) return 'stacco';
  return 'none';
}

export function roundToStep(value: number, step: number): number {
  const safeStep = step > 0 ? step : 2.5;
  return Math.round(value / safeStep) * safeStep;
}

export function calcWeightFromPercent(baseKg: number, percent: number, step: number): number {
  return roundToStep((baseKg * percent) / 100, step);
}

export function formatKg(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded).replace('.', ',');
}

export function formatPercentAndKg(
  percent: number | undefined,
  kg: number | undefined,
  percentRef?: '1rm' | 'topset'
): string | null {
  if (percent === undefined && kg === undefined) return null;
  if (percent !== undefined && kg !== undefined) {
    return `${percent}% · ${formatKg(kg)} kg`;
  }
  if (percent !== undefined) {
    return percentRef === 'topset' ? `${percent}% del top set` : `${percent}% · — kg`;
  }
  return `${formatKg(kg!)} kg`;
}

export function getLatestMaxes(
  maxes: MaxRecord[],
  asOfDate?: string
): Record<CoreLift, MaxRecord | undefined> {
  const eligible = asOfDate ? maxes.filter((m) => m.date <= asOfDate) : maxes;
  const sorted = [...eligible].sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    return b.id.localeCompare(a.id);
  });
  return {
    squat: sorted.find((m) => m.lift === 'squat'),
    panca: sorted.find((m) => m.lift === 'panca'),
    stacco: sorted.find((m) => m.lift === 'stacco'),
  };
}

export function resolveEffectiveMax(
  exerciseName: string,
  variant: string | undefined,
  defaultLift: LiftKey,
  maxes: MaxRecord[],
  overrides: Record<string, VariantOverride>,
  asOfDate?: string
): { lift: LiftKey; maxKg?: number; source: 'custom' | CoreLift | 'none' } {
  const exactKey = normalizeVariantKey(exerciseName, variant);
  const baseKey = normalizeVariantKey(exerciseName);
  const override = overrides[exactKey] ?? overrides[baseKey];

  if (override?.customMaxKg && override.customMaxKg > 0) {
    return {
      lift: override.lift ?? defaultLift,
      maxKg: override.customMaxKg,
      source: 'custom',
    };
  }

  const effectiveLift = override?.lift ?? defaultLift;
  if (effectiveLift === 'none') {
    return { lift: 'none', maxKg: undefined, source: 'none' };
  }

  const latest = getLatestMaxes(maxes, asOfDate)[effectiveLift];
  return {
    lift: effectiveLift,
    maxKg: latest?.weight,
    source: effectiveLift,
  };
}

export function liftLabelIT(lift: LiftKey | 'custom'): string {
  switch (lift) {
    case 'squat':
      return 'Squat';
    case 'panca':
      return 'Panca';
    case 'stacco':
      return 'Stacco';
    case 'custom':
      return 'Personalizzato';
    default:
      return 'Nessuno';
  }
}

export function parseNumberInput(raw: string): number | undefined {
  const normalized = raw.replace(',', '.').trim();
  if (!normalized) return undefined;
  const num = Number(normalized);
  if (!Number.isFinite(num) || num <= 0) return undefined;
  return num;
}
