-- Collapse asset kinds to file-type only; part-vs-piece role now lives in part_id.
UPDATE `assets` SET `kind` = 'pdf' WHERE `kind` IN ('full_score_pdf', 'part_pdf');--> statement-breakpoint
UPDATE `assets` SET `kind` = 'audio' WHERE `kind` = 'part_audio';
