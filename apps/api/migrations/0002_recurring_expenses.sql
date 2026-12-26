CREATE TABLE `recurring_expense` (
	`id` text PRIMARY KEY NOT NULL,
	`group_id` text NOT NULL,
	`paid_by` text NOT NULL,
	`created_by` text NOT NULL,
	`amount_paise` integer NOT NULL,
	`description` text NOT NULL,
	`category` text DEFAULT 'other' NOT NULL,
	`notes` text,
	`split_type` text DEFAULT 'equal' NOT NULL,
	`splits` text NOT NULL,
	`frequency` text NOT NULL,
	`start_date` text NOT NULL,
	`end_date` text,
	`next_index` integer DEFAULT 0 NOT NULL,
	`next_run_date` text,
	`last_run_date` text,
	`paused` integer DEFAULT false NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`group_id`) REFERENCES `group`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`paid_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `recurring_expense_group_id_idx` ON `recurring_expense` (`group_id`);--> statement-breakpoint
CREATE INDEX `recurring_expense_due_idx` ON `recurring_expense` (`paused`,`next_run_date`);--> statement-breakpoint
ALTER TABLE `expense` ADD `recurring_expense_id` text REFERENCES `recurring_expense`(`id`) ON UPDATE no action ON DELETE set null;--> statement-breakpoint
ALTER TABLE `expense` ADD `occurrence_date` text;--> statement-breakpoint
CREATE UNIQUE INDEX `expense_recurring_occurrence_idx` ON `expense` (`recurring_expense_id`,`occurrence_date`);