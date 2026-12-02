-- Session revocation (Phase E): sessions become bound to the user's
-- sessionVersion. Changing the password increments the version, instantly
-- invalidating every previously signed cookie. Additive only: new column with
-- a default — existing rows keep their data and nobody is logged out by this
-- migration itself (old cookies carry no version and match version 0).

ALTER TABLE "User" ADD COLUMN "sessionVersion" INTEGER NOT NULL DEFAULT 0;
