import type { MedicineScanResult, ReminderItem, TriageSession } from '../types';

export interface ConversationTurn {
  role: 'user' | 'assistant';
  text: string;
  timestamp: number;
}

export class SessionMemory {
  turns: ConversationTurn[] = [];
  triage: TriageSession | null = null;
  lastScan: MedicineScanResult | null = null;
  activeDoseAlert: ReminderItem | null = null;
  awaitingCheckInConfirm = false;
  awaitingScanReminderConfirm = false;

  addTurn(role: 'user' | 'assistant', text: string): void {
    this.turns.push({ role, text, timestamp: Date.now() });
    if (this.turns.length > 20) {
      this.turns = this.turns.slice(-20);
    }
  }

  clearTriage(): void {
    this.triage = null;
    this.awaitingCheckInConfirm = false;
  }
}
