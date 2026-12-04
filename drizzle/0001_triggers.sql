CREATE OR REPLACE FUNCTION trg_interaction_touch_prospect() RETURNS trigger AS $$
BEGIN
  UPDATE prospects
     SET last_contact_at = GREATEST(COALESCE(last_contact_at, NEW.occurred_at), NEW.occurred_at),
         updated_at = now()
   WHERE id = NEW.prospect_id;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER interactions_touch_prospect
  AFTER INSERT ON interactions
  FOR EACH ROW EXECUTE FUNCTION trg_interaction_touch_prospect();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION trg_task_touch_activity() RETURNS trigger AS $$
BEGIN
  -- Si el UPDATE no fijó last_activity_at explícitamente, lo actualiza a now()
  IF NEW.last_activity_at IS NOT DISTINCT FROM OLD.last_activity_at THEN
    NEW.last_activity_at := now();
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER tasks_touch_activity
  BEFORE UPDATE ON tasks
  FOR EACH ROW EXECUTE FUNCTION trg_task_touch_activity();
