CREATE TABLE "Message" (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "chatId" UUID NOT NULL REFERENCES "Chat"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  seq BIGINT NOT NULL,
  "senderId" UUID NOT NULL REFERENCES "User"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  "clientMessageId" UUID NOT NULL,
  text VARCHAR(4000),
  "replyToId" UUID,
  "attachmentId" UUID,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
  "editedAt" TIMESTAMPTZ(3),
  "deletedAt" TIMESTAMPTZ(3),
  version INTEGER NOT NULL DEFAULT 1,
  UNIQUE ("chatId", seq),
  UNIQUE ("senderId", "clientMessageId")
);

CREATE TABLE "ChatEvent" (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "chatId" UUID NOT NULL REFERENCES "Chat"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  seq BIGINT NOT NULL,
  type TEXT NOT NULL,
  "entityId" UUID NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
  UNIQUE ("chatId", seq)
);

CREATE TABLE "Outbox" (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "eventId" UUID NOT NULL REFERENCES "ChatEvent"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  topic TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  "nextAttemptAt" TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
  "publishedAt" TIMESTAMPTZ(3),
  UNIQUE ("eventId", topic)
);

CREATE INDEX "Outbox_publishedAt_nextAttemptAt_idx" ON "Outbox" ("publishedAt", "nextAttemptAt");
