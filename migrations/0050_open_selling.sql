-- Selling opens to every page (#186, plan D11 changed): the selling pilot
-- ends. sites.selling_allowed stays as the page's own switch, but it now
-- means "staff haven't turned selling off for this page": new pages start
-- with it on (src/lib/db.ts), and this turns it on for the pages made
-- before. The deploy's SELLING setting and the kill switch
-- (ops_flags.selling) still decide whether any page takes orders, and a
-- page still sells only after its owner finishes Start selling.
--
-- A page staff took out of the pilot keeps selling off: any flip of its
-- selling_allowed to 0 in selling_switches means staff chose that, so it
-- is left as it is. Every page turned on here gets its own row in
-- selling_switches, as a flip on /staff would, with this migration as the
-- actor.

INSERT INTO selling_switches (id, site_id, switch, value, actor)
SELECT lower(hex(randomblob(16))), s.id, 'sites.selling_allowed', 1,
  'migration-0050'
FROM sites s
WHERE s.selling_allowed = 0
  AND s.status != 'deleted'
  AND NOT EXISTS (
    SELECT 1 FROM selling_switches w
    WHERE w.site_id = s.id AND w.switch = 'sites.selling_allowed'
      AND w.value = 0
  );

UPDATE sites SET selling_allowed = 1,
  updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
WHERE selling_allowed = 0
  AND status != 'deleted'
  AND NOT EXISTS (
    SELECT 1 FROM selling_switches w
    WHERE w.site_id = sites.id AND w.switch = 'sites.selling_allowed'
      AND w.value = 0
  );
