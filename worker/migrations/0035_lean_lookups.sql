CREATE INDEX codes_lower_email ON codes (lower(email));
CREATE INDEX events_change ON events (item_id, id) WHERE actor_email IS NOT NULL AND kind <> 'mail';
CREATE INDEX events_mark ON events (item_id, id) WHERE kind = 'mark';
