ALTER TABLE `pieces` ADD `alt_titles` text;--> statement-breakpoint
CREATE TABLE `part_aliases` (
	`alias` text PRIMARY KEY NOT NULL,
	`canonical` text NOT NULL
);
