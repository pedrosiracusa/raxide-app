ALTER TABLE events ADD COLUMN settlement_mode TEXT NOT NULL DEFAULT 'minimized' CHECK (settlement_mode IN ('minimized', 'centralized'));
ALTER TABLE events ADD COLUMN central_participant_id TEXT REFERENCES participants(id) ON DELETE SET NULL;
