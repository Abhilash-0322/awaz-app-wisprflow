import { describe, expect, it } from 'vitest';
import { applyVoiceCorrection } from '../voice/voiceCorrection';
import { evaluateSpeechRecovery } from '../voice/speechRecovery';
import { enforceShortSpokenSentences } from '../voice/tts';
import { routeIntent } from '../orchestrator/intentRouter';
import { SessionMemory } from '../orchestrator/sessionMemory';
import { parseMedicineFromOcrText } from '../vision/medicineOcr';
import { pickBestWebSpeechAlternative } from '../voice/wisprClient';

describe('Awaaz Health Core Flows & Guardrails', () => {
  it('resolves mid-sentence self-corrections and normalizes Hinglish phrases', () => {
    const res = applyVoiceCorrection('Subah... nahi shaam 8 baje BP ki goli');
    expect(res.extractedTime).toBe('20:00');
    expect(res.extractedTimeLabel).toBe('8:00 PM');
    expect(res.normalizedText.toLowerCase()).toContain('blood pressure tablet');
  });

  it('triggers binary speech recovery when confidence is low on ambiguous pain', () => {
    const recovery = evaluateSpeechRecovery({
      transcript: 'Mujhe dard hai',
      confidence: 0.55,
      noiseLevelDb: 76,
    });
    expect(recovery?.needed).toBe(true);
    expect(recovery?.readbackPrompt).toContain('did you say headache or stomach ache?');
  });

  it('detects urgent red flags and escalates immediately', () => {
    const memory = new SessionMemory();
    const corr = applyVoiceCorrection(
      'Kal raat se chest mein heavy lag raha hai aur saans phool rahi hai'
    );
    const decision = routeIntent(corr.cleanedText, corr.normalizedText, 'hinglish', memory);
    expect(decision.intent).toBe('EMERGENCY');
    expect(decision.action).toBe('OPEN_EMERGENCY');
    expect(decision.spokenResponse).toBe(
      'Chest heaviness with breathlessness needs urgent medical care. Please do not wait.'
    );
  });

  it('guides non-urgent cough triage one question at a time and offers check-in', () => {
    const memory = new SessionMemory();
    const first = applyVoiceCorrection('Do din se halki khaansi aur gale mein kharaash hai');
    const d1 = routeIntent(first.cleanedText, first.normalizedText, 'hinglish', memory);
    expect(d1.intent).toBe('TRIAGE');
    expect(d1.spokenResponse).toContain('Kya bukhaar bhi hai?');

    const d2 = routeIntent('Nahi bukhaar nahi hai', 'Nahi bukhaar nahi hai', 'hinglish', memory);
    expect(d2.intent).toBe('TRIAGE');

    const d3 = routeIntent('Nahi koi dikkat nahi', 'Nahi koi dikkat nahi', 'hinglish', memory);
    expect(d3.spokenResponse).toContain('garare');
    expect(memory.awaitingCheckInConfirm).toBe(true);
  });

  it('never fabricates dosage on blurry OCR and parses Paracetamol 500mg cleanly', () => {
    const blurry = parseMedicineFromOcrText('x#7 ...', 25);
    expect(blurry.legible).toBe(false);
    expect(blurry.spokenSummary).toBe(
      'The handwriting is unclear. Please confirm with your pharmacist or doctor.'
    );

    const clear = parseMedicineFromOcrText(
      'PARACETAMOL TABLETS IP 500mg - 1 Tab After Food',
      92
    );
    expect(clear.legible).toBe(true);
    expect(clear.spokenSummary).toBe(
      'This is Paracetamol 500mg for fever and body pain. Your prescription shows one tablet after food.'
    );
  });

  it('enforces max 3 short sentences for elderly comprehension', () => {
    const long =
      'Sentence one. Sentence two. Sentence three. Sentence four should be cut.';
    expect(enforceShortSpokenSentences(long)).toBe(
      'Sentence one. Sentence two. Sentence three.'
    );
  });

  it('reranks Web Speech alternatives toward Indian medical terms', () => {
    const best = pickBestWebSpeechAlternative([
      { transcript: 'DP ki goli', confidence: 0.9 },
      { transcript: 'BP ki goli', confidence: 0.87 },
    ]);
    expect(best.transcript).toBe('BP ki goli');
  });

  it('blocks vulgar/profane inputs politely and stays in professional medical mode', () => {
    const memory = new SessionMemory();
    const res = routeIntent('What the fuck is this', 'what the fuck is this', 'en-IN', memory);
    expect(res.intent).toBe('GENERAL');
    expect(res.action).toBe('NONE');
    expect(res.spokenResponse).toContain('professional medical guidance assistant');
  });
});
