import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sortChatsByPinAndActivity } from "../chat-order";

test("pinned chats appear first while each group remains sorted by recent activity", () => {
  const chats = [
    { id: "new-unpinned", pinned: false, updated_at: "2026-12-20T12:00:00Z" },
    { id: "old-pinned", pinned: true, updated_at: "2026-12-18T12:00:00Z" },
    { id: "new-pinned", pinned: true, updated_at: "2026-12-19T12:00:00Z" },
    { id: "old-unpinned", updated_at: "2026-12-17T12:00:00Z" },
  ];
  assert.deepEqual(sortChatsByPinAndActivity(chats).map(chat => chat.id), [
    "new-pinned", "old-pinned", "new-unpinned", "old-unpinned",
  ]);
  assert.deepEqual(chats.map(chat => chat.id), ["new-unpinned", "old-pinned", "new-pinned", "old-unpinned"]);
});

test("the pinned-chat migration is repeatable and adds the pinned-first index", () => {
  const migration = readFileSync("supabase/pinned_chats_migration.sql", "utf8");
  assert.match(migration, /add column if not exists pinned boolean not null default false/);
  assert.match(migration, /chat_sessions_user_pinned_updated_idx/);
  assert.match(migration, /user_id, pinned desc, updated_at desc/);
});
