CREATE TABLE `project_ai_drafts` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`user_id` text NOT NULL,
	`revision` integer NOT NULL,
	`data` text NOT NULL,
	`created_at` integer NOT NULL,
	`applied_at` integer,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `project_ai_drafts_project_user` ON `project_ai_drafts` (`project_id`,`user_id`);--> statement-breakpoint
CREATE TABLE `project_ai_keys` (
	`project_id` text NOT NULL,
	`user_id` text NOT NULL,
	`member_id` text,
	`owner_email` text,
	`token_hash` text NOT NULL,
	`expires_at` integer NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`member_id`) REFERENCES `project_members`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `project_ai_keys_project_user` ON `project_ai_keys` (`project_id`,`user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `project_ai_keys_hash` ON `project_ai_keys` (`token_hash`);