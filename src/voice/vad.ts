/**
 * Adaptive Voice Activity Detection (VAD) for Indian household environments
 * (filters steady TV, fan, traffic, and pressure-cooker background noise).
 */

export interface VadMetrics {
  rms: number;
  noiseFloorRms: number;
  snrDb: number;
  isSpeech: boolean;
  estimatedNoiseDb: number;
}

export class AdaptiveHouseholdVad {
  private noiseFloor = 0.012;
  private readonly alpha = 0.08;
  private readonly speechThresholdMultiplier = 2.4;

  reset(): void {
    this.noiseFloor = 0.012;
  }

  analyzeFrame(samples: Float32Array): VadMetrics {
    let sumSq = 0;
    for (let i = 0; i < samples.length; i++) {
      sumSq += samples[i] * samples[i];
    }
    const rms = Math.sqrt(sumSq / Math.max(1, samples.length));

    // Update noise floor slowly when frame is near or below current floor
    if (rms < this.noiseFloor * 1.8) {
      this.noiseFloor =
        (1 - this.alpha) * this.noiseFloor + this.alpha * Math.max(0.004, rms);
    }

    const snrRatio = rms / Math.max(0.003, this.noiseFloor);
    const snrDb = 20 * Math.log10(Math.max(0.1, snrRatio));
    const isSpeech = rms > Math.max(0.022, this.noiseFloor * this.speechThresholdMultiplier);

    // Map RMS noise floor to rough household dB scale (30dB quiet -> 80dB loud)
    const estimatedNoiseDb = Math.round(
      Math.min(85, Math.max(30, 85 + 20 * Math.log10(Math.max(0.002, this.noiseFloor))))
    );

    return {
      rms,
      noiseFloorRms: this.noiseFloor,
      snrDb,
      isSpeech,
      estimatedNoiseDb,
    };
  }
}
