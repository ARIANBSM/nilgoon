import type { AlertConfig, AthleteSummary, CoachAlert } from './coachInsights';
import type {
  ConnectionRow,
  RosterProfileRow,
  GroupRow,
  InvitationRow,
  NoteRow,
  AlertReviewRow,
} from './coachCloud';
import type { MorningCheck, TrainingSession } from './types';

export interface CoachDataset {
  connections: ConnectionRow[];
  roster: Record<string, RosterProfileRow>;
  checks: Record<string, MorningCheck[]>;
  sessions: Record<string, TrainingSession[]>;
  groups: GroupRow[];
  invitations: InvitationRow[];
  notes: NoteRow[];
  reviews: AlertReviewRow[];
  alertConfig: AlertConfig;
  loadedAt: string;
}

export interface CoachActions {
  refresh: () => Promise<void>;
  toast: (msg: string) => void;
  navigate: (hash: string) => void;
  addGroup: (name: string) => Promise<void>;
  renameGroup: (id: string, name: string) => Promise<void>;
  deleteGroup: (id: string) => Promise<void>;
  assignGroup: (connectionId: string, groupId: string | null) => Promise<void>;
  revokeConnection: (connectionId: string) => Promise<void>;
  createInvitation: (label: string, days: number) => Promise<InvitationRow | null>;
  revokeInvitation: (id: string) => Promise<void>;
  saveNote: (input: { id?: string; athleteId: string; title: string; body: string }) => Promise<boolean>;
  deleteNote: (id: string) => Promise<void>;
  markReviewed: (a: CoachAlert) => Promise<void>;
  saveConfig: (config: AlertConfig) => Promise<void>;
  summaries: AthleteSummary[];
}
