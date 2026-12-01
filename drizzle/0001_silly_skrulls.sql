CREATE TABLE `projects` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`start_date` text NOT NULL,
	`end_date` text NOT NULL,
	`revision` integer NOT NULL,
	`data` text NOT NULL,
	`updated_at` integer NOT NULL,
	`view_token` text,
	`edit_token` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `projects_view_token_unique` ON `projects` (`view_token`);--> statement-breakpoint
CREATE UNIQUE INDEX `projects_edit_token_unique` ON `projects` (`edit_token`);