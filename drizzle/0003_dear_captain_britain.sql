CREATE TABLE `split_expenses` (
	`id` text PRIMARY KEY NOT NULL,
	`scope` text NOT NULL,
	`title` text NOT NULL,
	`spent_on` text NOT NULL,
	`currency` text NOT NULL,
	`amount_minor` integer NOT NULL,
	`amount_twd` integer NOT NULL,
	`rate` text NOT NULL,
	`rate_date` text NOT NULL,
	`rate_source` text NOT NULL,
	`payer_id` text NOT NULL,
	`shares` text NOT NULL,
	`created_at` integer NOT NULL,
	`deleted_at` integer
);
--> statement-breakpoint
CREATE INDEX `split_expenses_scope_date` ON `split_expenses` (`scope`,`spent_on`);--> statement-breakpoint
CREATE TABLE `split_members` (
	`id` text PRIMARY KEY NOT NULL,
	`scope` text NOT NULL,
	`name` text NOT NULL,
	`name_key` text NOT NULL,
	`active` integer DEFAULT 1 NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `split_members_scope_name` ON `split_members` (`scope`,`name_key`);