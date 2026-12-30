CREATE TABLE "Chat" (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  type TEXT NOT NULL,
  "directPairKey" TEXT UNIQUE,
  title TEXT,
  "lastSeq" BIGINT NOT NULL DEFAULT 0,
  "archivedAt" TIMESTAMPTZ(3),
  CHECK ((type = 'direct') = ("directPairKey" IS NOT NULL))
);

CREATE TABLE "Membership" (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "chatId" UUID NOT NULL REFERENCES "Chat"(id) ON DELETE CASCADE ON UPDATE CASCADE,
  "userId" UUID NOT NULL REFERENCES "User"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  role TEXT NOT NULL DEFAULT 'member',
  "joinedSeq" BIGINT NOT NULL DEFAULT 1,
  "leftSeq" BIGINT,
  "deliveredSeq" BIGINT NOT NULL DEFAULT 0,
  "readSeq" BIGINT NOT NULL DEFAULT 0,
  muted BOOLEAN NOT NULL DEFAULT false
);

CREATE UNIQUE INDEX "Membership_active_pair" ON "Membership" ("chatId", "userId")
  WHERE "leftSeq" IS NULL;
CREATE INDEX "Membership_userId_leftSeq_idx" ON "Membership" ("userId", "leftSeq");
