CREATE TABLE `expense_entries` (
	`id` text PRIMARY KEY NOT NULL,
	`scope` text NOT NULL,
	`title` text NOT NULL,
	`category` text DEFAULT '其他' NOT NULL,
	`spent_on` text NOT NULL,
	`currency` text NOT NULL,
	`amount_minor` integer NOT NULL,
	`amount_twd` integer NOT NULL,
	`rate` text NOT NULL,
	`rate_date` text NOT NULL,
	`rate_source` text NOT NULL,
	`payer_id` text,
	`shares` text NOT NULL,
	`created_at` integer NOT NULL,
	`deleted_at` integer
);
--> statement-breakpoint
CREATE INDEX `expense_entries_scope_date` ON `expense_entries` (`scope`,`spent_on`);--> statement-breakpoint
DROP TABLE `split_expenses`;
--> statement-breakpoint
UPDATE projects
SET data = json_set(data, '$.expenses', json('[]')), revision = revision + 1
WHERE CASE WHEN json_valid(data) THEN json_array_length(data, '$.expenses') ELSE 0 END > 0;
--> statement-breakpoint
UPDATE trips
SET data = json_set(data, '$.expenses', json('[]')), revision = revision + 1
WHERE CASE WHEN json_valid(data) THEN json_array_length(data, '$.expenses') ELSE 0 END > 0;
