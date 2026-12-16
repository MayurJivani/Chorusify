ALTER TABLE "users" ADD COLUMN "club_sub" text;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_club_sub_unique" UNIQUE("club_sub");