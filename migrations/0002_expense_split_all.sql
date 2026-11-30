ALTER TABLE expenses ADD COLUMN split_all INTEGER NOT NULL DEFAULT 0;

UPDATE expenses
SET split_all = 1
WHERE (
  SELECT COUNT(*) FROM expense_participants ep WHERE ep.expense_id = expenses.id
) = (
  SELECT COUNT(*) FROM participants p WHERE p.event_id = expenses.event_id
);
