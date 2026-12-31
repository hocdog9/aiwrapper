import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { FREE_CHAT_LIMIT, FREE_PROJECT_LIMIT, PREMIUM_CHAT_LIMIT, PREMIUM_PROJECT_LIMIT,
  UNLIMITED_CHATS_ITEM_ID, UNLIMITED_PROJECTS_ITEM_ID, getWorkspaceLimits } from "../workspace-limits";

test("workspace limits reflect plan and owned Premium upgrades", () => {
  assert.equal(FREE_CHAT_LIMIT, 3);
  assert.equal(FREE_PROJECT_LIMIT, 1);
  assert.equal(PREMIUM_CHAT_LIMIT, 25);
  assert.equal(PREMIUM_PROJECT_LIMIT, 5);
  assert.deepEqual(getWorkspaceLimits("free", "active"), { premium: false, chatLimit: 3, projectLimit: 1 });
  assert.deepEqual(getWorkspaceLimits("premium", "active"), { premium: true, chatLimit: 25, projectLimit: 5 });
  assert.deepEqual(getWorkspaceLimits("premium", "trialing", [UNLIMITED_CHATS_ITEM_ID]), { premium: true, chatLimit: Infinity, projectLimit: 5 });
  assert.deepEqual(getWorkspaceLimits("premium", "inactive", [UNLIMITED_CHATS_ITEM_ID, UNLIMITED_PROJECTS_ITEM_ID]), { premium: false, chatLimit: 3, projectLimit: 1 });
});

test("only active Premium can add files, including through direct chat upserts", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated;
      create table user_billing(user_id int, plan_id text, subscription_status text, subscription_period_end timestamptz, current_period_end timestamptz);
      create table chat_sessions(id int primary key, user_id int, chat jsonb);
      create table projects(id int primary key, user_id int, files jsonb);
      insert into user_billing values (1, 'free', 'active', null, now() + interval '1 day'),
        (2, 'premium', 'active', null, now() + interval '1 day');`);
    await db.exec(readFileSync(new URL("../../supabase/premium_uploads_migration.sql", import.meta.url), "utf8"));
    await db.exec(`insert into chat_sessions values (1, 1, '[{"content":"Hello","images":[],"attachedFileNames":[]}]');
      insert into projects values (1, 1, '[]'), (2, 2, '[{"name":"notes.txt"}]');
      insert into chat_sessions values (2, 2, '[{"images":[{}]}]');`);
    await assert.rejects(db.exec("update projects set files = '[{}]' where id = 1"), /PREMIUM_UPLOAD_REQUIRED/);
    await assert.rejects(db.exec(`update chat_sessions set chat = '[{"content":"Read\\n\\nAttached file: notes.txt\\ntext"}]' where id = 1`), /PREMIUM_UPLOAD_REQUIRED/);
    await db.exec(`update user_billing set subscription_period_end = now() - interval '1 day' where user_id = 2;
      insert into chat_sessions values (2, 2, '[{"images":[{}]},{"content":"Follow up"}]')
        on conflict(id) do update set chat = excluded.chat;
      update projects set files = '[]' where id = 2;`);
    await assert.rejects(db.exec(`update chat_sessions set chat = '[{"images":[{"name":"new.png"}]}]' where id = 2`), /PREMIUM_UPLOAD_REQUIRED/);
  } finally {
    await db.close();
  }
});

test("database triggers enforce tier limits and activate owned upgrades only for Premium", async () => {
  const db = new PGlite();
  const freeUser = "00000000-0000-4000-8000-000000000001";
  const premiumUser = "00000000-0000-4000-8000-000000000002";
  const upgradedUser = "00000000-0000-4000-8000-000000000003";
  const lapsedUser = "00000000-0000-4000-8000-000000000004";
  const rows = (user: string, count: number, prefix: string) => Array.from({ length: count }, (_, index) =>
    `('${prefix}${String(index + 1).padStart(12, "0")}', '${user}')`).join(",");
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role;
      create schema auth;
      create table auth.users(id uuid primary key);
      create table user_billing(user_id uuid primary key, plan_id text, subscription_status text, current_period_end timestamptz, subscription_period_end timestamptz);
      create table chat_sessions(id uuid primary key, user_id uuid not null references auth.users(id));
      create table projects(id uuid primary key, user_id uuid not null references auth.users(id));
      create table shop_purchases(user_id uuid references auth.users(id), item_id text, price_paid integer, primary key(user_id,item_id));
      create table shop_wallets(user_id uuid primary key references auth.users(id), balance integer, updated_at timestamptz default now());
      insert into auth.users values ('${freeUser}'), ('${premiumUser}'), ('${upgradedUser}'), ('${lapsedUser}');
      insert into user_billing values
        ('${freeUser}', 'free', 'active', now() + interval '1 month', null),
        ('${premiumUser}', 'premium', 'active', now() + interval '1 month', now() + interval '1 month'),
        ('${upgradedUser}', 'premium', 'active', now() + interval '1 month', now() + interval '1 month'),
        ('${lapsedUser}', 'premium', 'inactive', now() - interval '1 day', now() - interval '1 day');
      insert into shop_purchases values
        ('${upgradedUser}', 'unlimited-chats', 100), ('${upgradedUser}', 'unlimited-projects', 100),
        ('${lapsedUser}', 'unlimited-chats', 100), ('${lapsedUser}', 'unlimited-projects', 100);`);
    await db.exec(`create function enforce_free_chat_limit() returns trigger language plpgsql as $$ begin raise exception 'FREE_CHAT_LIMIT'; end $$;
      create trigger enforce_free_chat_limit_trigger before insert on chat_sessions for each row execute function enforce_free_chat_limit();
      create function enforce_free_project_limit() returns trigger language plpgsql as $$ begin raise exception 'FREE_PROJECT_LIMIT'; end $$;
      create trigger enforce_free_project_limit_trigger before insert on projects for each row execute function enforce_free_project_limit();`);
    const migration = readFileSync(new URL("../../supabase/workspace_reward_limits_migration.sql", import.meta.url), "utf8");
    await db.exec(migration);

    await db.exec(`insert into chat_sessions values ${rows(freeUser, 3, "10000000-0000-4000-8000-")}; insert into projects values ${rows(freeUser, 1, "20000000-0000-4000-8000-")};`);
    await db.exec(`insert into chat_sessions values ('10000000-0000-4000-8000-000000000001','${freeUser}')
      on conflict(id) do update set user_id = excluded.user_id;`);
    await assert.rejects(db.exec(`insert into chat_sessions values ('10000000-0000-4000-9000-000000000001','${freeUser}')`), /WORKSPACE_CHAT_LIMIT/);
    await assert.rejects(db.exec(`insert into projects values ('20000000-0000-4000-9000-000000000001','${freeUser}')`), /WORKSPACE_PROJECT_LIMIT/);

    await db.exec(`insert into chat_sessions values ${rows(premiumUser, 25, "30000000-0000-4000-8000-")}; insert into projects values ${rows(premiumUser, 5, "40000000-0000-4000-8000-")};`);
    await assert.rejects(db.exec(`insert into chat_sessions values ('30000000-0000-4000-9000-000000000001','${premiumUser}')`), /WORKSPACE_CHAT_LIMIT/);
    await assert.rejects(db.exec(`insert into projects values ('40000000-0000-4000-9000-000000000001','${premiumUser}')`), /WORKSPACE_PROJECT_LIMIT/);

    await db.exec(`insert into chat_sessions values ${rows(upgradedUser, 26, "50000000-0000-4000-8000-")}; insert into projects values ${rows(upgradedUser, 6, "60000000-0000-4000-8000-")};`);
    assert.equal((await db.query<{ count: number }>(`select count(*)::int count from chat_sessions where user_id='${upgradedUser}'`)).rows[0]?.count, 26);

    await db.exec(`insert into chat_sessions values ${rows(lapsedUser, 3, "70000000-0000-4000-8000-")}`);
    await assert.rejects(db.exec(`insert into chat_sessions values ('70000000-0000-4000-9000-000000000001','${lapsedUser}')`), /WORKSPACE_CHAT_LIMIT/);
  } finally { await db.close(); }
});


test("downgrades lock excess workspace rows and restore them on renewal", async () => {
  const db = new PGlite();
  const owner = "00000000-0000-4000-8000-000000000001";
  const other = "00000000-0000-4000-8000-000000000002";
  const id = (n: number) => "10000000-0000-4000-8000-" + String(n).padStart(12, "0");
  const sql = (name: string) => readFileSync(`supabase/${name}.sql`, "utf8");
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role;
      create schema auth; create schema private;
      grant usage on schema auth, private to authenticated;
      create function auth.uid() returns uuid language sql stable as
        $$ select current_setting('request.jwt.claim.sub')::uuid $$;
      create table auth.users(id uuid primary key);
      insert into auth.users values ('${owner}'), ('${other}');
      create table user_billing(user_id uuid primary key, plan_id text, subscription_status text,
        current_period_end timestamptz, subscription_period_end timestamptz);
      create table shop_purchases(user_id uuid, item_id text, price_paid integer);
      create table shop_wallets(user_id uuid, balance integer, updated_at timestamptz);
      insert into user_billing values ('${owner}', 'premium', 'active', now() + interval '1 day', now() + interval '1 day');
      insert into shop_purchases values ('${owner}', 'unlimited-chats', 50), ('${owner}', 'unlimited-projects', 50);`);
    await db.exec(sql("chat_sessions_migration"));
    await db.exec(sql("projects_migration"));
    await db.exec("grant select,insert,update,delete on chat_sessions to authenticated");
    await db.exec(sql("workspace_reward_limits_migration"));
    await db.exec(sql("workspace_downgrade_migration"));
    await db.exec(sql("workspace_downgrade_migration"));
    await db.exec(`set request.jwt.claim.sub = '${owner}'; set role authenticated;
      insert into projects(id,user_id,name) values ('${id(1)}','${owner}','First'), ('${id(2)}','${owner}','Second');
      insert into chat_sessions(id,user_id,title,pinned,project_id,updated_at) values
        ('${id(3)}','${owner}','Pinned',true,null,now()-interval '5 days'),
        ('${id(4)}','${owner}','Older',false,null,now()-interval '4 days'),
        ('${id(5)}','${owner}','Recent',false,null,now()-interval '2 days'),
        ('${id(6)}','${owner}','First project',false,'${id(1)}',now()-interval '1 day'),
        ('${id(7)}','${owner}','Second project',false,'${id(2)}',now());`);
    const status = async (n: number) => (await db.query<{ access: { canChat: boolean } }>(`select workspace_status('${id(n)}') as access`)).rows[0].access;
    assert.deepEqual(await status(7), { premium: true, lockedChats: 0, lockedProjects: 0, canChat: true });
    await db.exec("reset role; update user_billing set subscription_period_end=now()-interval '1 second'; set role authenticated");
    assert.deepEqual(await status(7), { premium: false, lockedChats: 2, lockedProjects: 1, canChat: false });
    assert.deepEqual((await db.query("select id from chat_sessions order by id")).rows, [3,5,6].map(n => ({ id: id(n) })));
    assert.deepEqual((await db.query("select id from projects")).rows, [{ id: id(1) }]);
    assert.equal((await status(3)).canChat, true);
    assert.equal((await status(8)).canChat, false);
    assert.equal((await db.query(`update chat_sessions set title='Blocked' where id='${id(4)}'`)).affectedRows, 0);
    assert.equal((await db.query(`delete from projects where id='${id(2)}'`)).affectedRows, 0);
    await assert.rejects(db.exec(`insert into chat_sessions(id,user_id,title) values ('${id(4)}','${owner}','Blocked')
      on conflict(id) do update set title=excluded.title`), /row-level security/);
    await db.exec(`reset role; update user_billing set plan_id='free',subscription_period_end=null; set role authenticated`);
    assert.equal((await status(4)).canChat, false);
    await db.exec("reset role; update user_billing set plan_id='premium',subscription_period_end=now()+interval '1 day'; set role authenticated");
    assert.equal((await db.query("select * from chat_sessions")).rows.length, 5);
    assert.equal((await db.query("select * from projects")).rows.length, 2);
    await db.exec("reset role; update user_billing set plan_id='free',subscription_period_end=null; set role authenticated");
    await db.exec(`delete from chat_sessions where id='${id(5)}'`);
    assert.equal((await status(4)).canChat, true);
    assert.equal((await status(7)).canChat, false);
    await db.exec(`delete from chat_sessions where id in ('${id(3)}','${id(4)}')`);
    assert.equal((await status(8)).canChat, true);
    assert.equal((await status(7)).canChat, false);
    await db.exec(`delete from projects where id='${id(1)}'`);
    assert.equal((await status(7)).canChat, true);
    assert.equal((await status(6)).canChat, true);
    await db.exec(`set request.jwt.claim.sub = '${other}'`);
    assert.deepEqual((await db.query("select * from chat_sessions")).rows, []);
    assert.deepEqual(await status(7), { premium: false, lockedChats: 0, lockedProjects: 0, canChat: true });
    // A new row is absent from the visible IDs before the insert. An upsert
    // checks SELECT visibility at that point, even when there is no conflict.
    const newChat = `insert into chat_sessions(id,user_id,title) values ('${id(8)}','${other}','New chat')`;
    await assert.rejects(db.exec(`${newChat} on conflict(id) do update set title=excluded.title`), /Active chats/);
    await db.exec(newChat);
    await db.exec(`update chat_sessions set title='First question' where id='${id(8)}'`);
    assert.deepEqual((await db.query("select title from chat_sessions")).rows, [{ title: "First question" }]);
    await db.exec(`reset role; update user_billing set plan_id='premium', subscription_period_end=now()+interval '1 day';
      set request.jwt.claim.sub = '${owner}'; set role authenticated`);
    assert.equal((await db.query("select * from chat_sessions")).rows.length, 2);
    assert.equal((await db.query("select * from projects")).rows.length, 1);
  } finally {
    await db.close();
  }
});
