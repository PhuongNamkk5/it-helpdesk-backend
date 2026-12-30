ALTER TABLE tickets ADD COLUMN assigned_to_id INTEGER REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX tickets_assigned_to_id_status_idx ON tickets(assigned_to_id,status);
ALTER TABLE ticket_events ADD COLUMN previous_assignee_id INTEGER, ADD COLUMN assignee_id INTEGER;
