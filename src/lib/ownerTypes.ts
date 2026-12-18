import type { OwnerAuditRow, OwnerPlatformSettings, OwnerUserRow } from './ownerCloud';

export interface OwnerActions {
  refresh: () => Promise<void>;
  toast: (msg: string) => void;
  navigate: (hash: string) => void;
  /** Returns null on success or an error message. */
  setRole: (user: OwnerUserRow, role: 'athlete' | 'coach' | 'admin') => Promise<string | null>;
  setStatus: (user: OwnerUserRow, status: 'active' | 'suspended') => Promise<string | null>;
  saveSettings: (input: {
    allow_new_signups: boolean;
    allow_coach_requests: boolean;
    invitation_max_days: number;
  }) => Promise<string | null>;
}

export interface OwnerData {
  users: OwnerUserRow[];
  audit: OwnerAuditRow[];
  settings: OwnerPlatformSettings;
  loadedAt: string;
}
