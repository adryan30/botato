ALTER TABLE "tga_participants" ALTER COLUMN "steam_id64" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "tga_participants" ALTER COLUMN "wishlist_url" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "tga_events" ADD COLUMN "invite_only" boolean DEFAULT false NOT NULL;