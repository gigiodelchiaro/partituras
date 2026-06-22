/**
 * Ensemble presets: map an `ensemble_type` to its default part labels so the UI
 * can pre-fill parts when creating a piece. This is the *only* place that knows
 * about specific voicings — adding a new ensemble (e.g. string quartet) is a
 * change here, never a schema change. That's what keeps choir → multi-instrument
 * expansion cheap.
 */
import type { EnsembleType } from "../db/schema.ts";

export interface EnsemblePreset {
  type: EnsembleType;
  /** i18n key for the human label (resolved client-side). */
  labelKey: string;
  /** Default part labels pre-filled when creating a piece of this type. */
  defaultParts: string[];
}

export const ENSEMBLE_PRESETS: Record<EnsembleType, EnsemblePreset> = {
  choir: { type: "choir", labelKey: "ensemble.choir", defaultParts: ["Soprano", "Contralto", "Tenor", "Baixo"] },
  piano: { type: "piano", labelKey: "ensemble.piano", defaultParts: ["Piano"] },
  ensemble: { type: "ensemble", labelKey: "ensemble.ensemble", defaultParts: [] },
  other: { type: "other", labelKey: "ensemble.other", defaultParts: [] },
};

export const ENSEMBLE_TYPES = Object.keys(ENSEMBLE_PRESETS) as EnsembleType[];

export function presetFor(type: EnsembleType): EnsemblePreset {
  return ENSEMBLE_PRESETS[type];
}
