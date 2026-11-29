// Database security tests. Run with: DATABASE_URL=postgres://... npm run test:db
// Each test runs as a real Postgres role (authenticated / anon / service_role) so RLS and grants are enforced.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { buildDatabase, connect, createUser, asUser, asAnon, fails } from "./setup.mjs";

let db;
let student, unverified, verified, otherVerified, admin;
let pendingVerificationId, otherVerificationId, postId;

before(async () => {
  await buildDatabase();
  db = await connect();
  unverified = await createUser(db, { name: "Unverified" });
  student = await createUser(db, { name: "Pending Student", college: "Campus A" });
  verified = await createUser(db, { name: "Verified A", college: "Campus A", verified: true });
  otherVerified = await createUser(db, { name: "Verified B", college: "Campus B", verified: true });
  admin = await createUser(db, { name: "Admin", admin: true, email: "admin@example.edu" });

  // Each student submits a document in their own folder (as that student).
  const sub = (uid, path) => asUser(db, uid, (c) => c.query(
    "insert into public.student_verifications(user_id, document_path, document_type, status) values ($1,$2,'college_id','pending') returning id",
    [uid, path]), { commit: true });
  pendingVerificationId = (await sub(student, `${student}/doc-1.pdf`)).rows[0].id;
  otherVerificationId = (await sub(otherVerified, `${otherVerified}/doc-2.pdf`)).rows[0].id;
  await db.query("insert into storage.objects(bucket_id,name,owner) values ('student-verification',$1,$2),('student-verification',$3,$4)",
    [`${student}/doc-1.pdf`, student, `${otherVerified}/doc-2.pdf`, otherVerified]);
});

after(async () => { if (db) await db.end(); });

// ---------- Profiles: students cannot escalate ----------
test("student cannot set own is_verified", async () => {
  const err = await asUser(db, student, (c) => fails(c, "update public.profiles set is_verified = true where id = $1", [student]));
  assert.ok(err, "expected permission denied");
  assert.match(err, /permission denied/);
});

test("student cannot set own role to admin", async () => {
  const err = await asUser(db, student, (c) => fails(c, "update public.profiles set role = 'admin' where id = $1", [student]));
  assert.match(err, /permission denied/);
});

test("student cannot change another user's profile name", async () => {
  const rows = await asUser(db, student, async (c) => {
    const r = await c.query("update public.profiles set full_name = 'hacked' where id = $1 returning id", [otherVerified]);
    return r.rowCount;
  });
  assert.equal(rows, 0);
});

test("student can edit permitted profile fields", async () => {
  const rows = await asUser(db, student, async (c) => {
    const r = await c.query("update public.profiles set bio = 'hello', course = 'MCA' where id = $1 returning id", [student]);
    return r.rowCount;
  });
  assert.equal(rows, 1);
});

test("signup trigger creates profile as non-admin, unverified", async () => {
  const { rows } = await db.query("select role, is_verified from public.profiles where id = $1", [unverified]);
  assert.equal(rows[0].role, "student");
  assert.equal(rows[0].is_verified, false);
});

// ---------- Verification workflow ----------
test("student cannot self-approve their verification", async () => {
  const err = await asUser(db, student, (c) => fails(c,
    "update public.student_verifications set status = 'approved' where id = $1", [pendingVerificationId]));
  // UPDATE is not granted to students (migration 0008) so the statement is refused. Confirm nothing changed.
  assert.match(err ?? "", /permission denied/);
  const { rows } = await db.query("select status from public.student_verifications where id = $1", [pendingVerificationId]);
  assert.equal(rows[0].status, "pending");
});

test("student cannot insert a verification already approved", async () => {
  const err = await asUser(db, unverified, (c) => fails(c,
    "insert into public.student_verifications(user_id,document_path,document_type,status) values ($1,$2,'college_id','approved')",
    [unverified, `${unverified}/x.pdf`]));
  assert.ok(err, "expected RLS violation");
});

test("student cannot upload a verification document into another user's folder", async () => {
  const err = await asUser(db, unverified, (c) => fails(c,
    "insert into public.student_verifications(user_id,document_path,document_type,status) values ($1,$2,'college_id','pending')",
    [unverified, `${student}/fake.pdf`]));
  assert.ok(err, "expected RLS violation");
});

test("student cannot read another student's verification row", async () => {
  const rows = await asUser(db, student, async (c) => (await c.query("select id from public.student_verifications")).rows);
  assert.deepEqual(rows.map((r) => r.id), [pendingVerificationId]);
});

test("student cannot read another student's document from storage", async () => {
  const rows = await asUser(db, verified, async (c) => (await c.query(
    "select name from storage.objects where bucket_id='student-verification'")).rows);
  assert.equal(rows.length, 0, "verified peers must not see documents");
});

test("student can read own document path only", async () => {
  const rows = await asUser(db, student, async (c) => (await c.query(
    "select name from storage.objects where bucket_id='student-verification'")).rows);
  assert.deepEqual(rows.map((r) => r.name), [`${student}/doc-1.pdf`]);
});

test("anon has no table access at all", async () => {
  const err = await asAnon(db, (c) => fails(c, "select id from public.student_verifications"));
  assert.match(err ?? "", /permission denied/);
});

// ---------- Admin-only operations ----------
test("authenticated user cannot read verification audit table", async () => {
  const err = await asUser(db, admin, (c) => fails(c, "select * from public.student_verification_audit"));
  assert.match(err ?? "", /permission denied/);
});

test("authenticated user cannot execute admin review function directly", async () => {
  const err = await asUser(db, student, (c) => fails(c,
    "select public.admin_review_student_verification($1,$2,'approved',null)", [pendingVerificationId, student]));
  assert.match(err ?? "", /permission denied/);
});

test("anon cannot execute admin review function", async () => {
  const err = await asAnon(db, (c) => fails(c,
    "select public.admin_review_student_verification($1,$2,'approved',null)", [pendingVerificationId, admin]));
  assert.match(err ?? "", /permission denied/);
});

test("rejection without a reason is refused by the database", async () => {
  await db.query("begin");
  try {
    await db.query("select public.admin_review_student_verification($1,$2,'rejected',' ')", [pendingVerificationId, admin]);
    assert.fail("expected exception");
  } catch (e) { assert.match(e.message, /rejection reason is required/); }
  finally { await db.query("rollback"); }
});

test("admin approval grants verified status and writes an audit row", async () => {
  await db.query("begin");
  try {
    await db.query("select public.admin_review_student_verification($1,$2,'approved',null)", [pendingVerificationId, admin]);
    const p = await db.query("select is_verified from public.profiles where id=$1", [student]);
    assert.equal(p.rows[0].is_verified, true);
    const a = await db.query("select new_status from public.student_verification_audit where verification_id=$1", [pendingVerificationId]);
    assert.equal(a.rows[0].new_status, "approved");
  } finally { await db.query("rollback"); }
});

test("admin rejection keeps student unverified and records reason", async () => {
  await db.query("begin");
  try {
    await db.query("select public.admin_review_student_verification($1,$2,'rejected','Blurry document')", [pendingVerificationId, admin]);
    const p = await db.query("select is_verified from public.profiles where id=$1", [student]);
    assert.equal(p.rows[0].is_verified, false);
    const v = await db.query("select status, review_reason from public.student_verifications where id=$1", [pendingVerificationId]);
    assert.equal(v.rows[0].status, "rejected");
    assert.equal(v.rows[0].review_reason, "Blurry document");
  } finally { await db.query("rollback"); }
});

test("a reviewed request cannot be reviewed twice", async () => {
  await db.query("begin");
  try {
    await db.query("select public.admin_review_student_verification($1,$2,'approved',null)", [pendingVerificationId, admin]);
    await assert.rejects(
      db.query("select public.admin_review_student_verification($1,$2,'rejected','late')", [pendingVerificationId, admin]),
      /already been reviewed/);
  } finally { await db.query("rollback"); }
});

// ---------- Verified vs unverified social access ----------
test("unverified student cannot read posts", async () => {
  await db.query("insert into public.posts(user_id, content) values ($1,'secret campus news') ", [verified]).then(async () => {
    postId = (await db.query("select id from public.posts where content='secret campus news'")).rows[0].id;
  });
  const rows = await asUser(db, unverified, async (c) => (await c.query("select id from public.posts")).rows);
  assert.equal(rows.length, 0);
});

test("unverified student cannot create posts, likes or comments", async () => {
  await asUser(db, unverified, async (c) => {
    assert.ok(await fails(c, "insert into public.posts(user_id, content) values ($1,'x')", [unverified]));
    assert.ok(await fails(c, "insert into public.post_likes(post_id,user_id) values ($1,$2)", [postId, unverified]));
    assert.ok(await fails(c, "insert into public.post_comments(post_id,user_id,body) values ($1,$2,'hi')", [postId, unverified]));
  });
});

test("verified student can read posts, like and comment", async () => {
  await asUser(db, verified, async (c) => {
    assert.equal((await c.query("select id from public.posts")).rowCount, 1);
    assert.equal(await fails(c, "insert into public.post_likes(post_id,user_id) values ($1,$2)", [postId, verified]), null);
    assert.equal(await fails(c, "insert into public.post_comments(post_id,user_id,body) values ($1,$2,'nice')", [postId, verified]), null);
  });
});

test("student cannot post as another user", async () => {
  const err = await asUser(db, verified, (c) => fails(c, "insert into public.posts(user_id, content) values ($1,'spoof')", [otherVerified]));
  assert.ok(err);
});

test("students cannot delete another student's post", async () => {
  const rows = await asUser(db, otherVerified, async (c) => (await c.query("delete from public.posts where id=$1 returning id", [postId])).rows);
  assert.equal(rows.length, 0);
});

// ---------- Profile visibility ----------
test("unverified user sees only their own profile", async () => {
  const rows = await asUser(db, unverified, async (c) => (await c.query("select id from public.profiles")).rows);
  assert.deepEqual(rows.map((r) => r.id), [unverified]);
});

test("verified student sees verified peers but not unverified profiles", async () => {
  const ids = await asUser(db, verified, async (c) => (await c.query("select id from public.profiles")).rows.map((r) => r.id));
  assert.ok(ids.includes(verified) && ids.includes(otherVerified));
  assert.ok(!ids.includes(unverified), "unverified profile must be hidden from verified students");
  assert.ok(!ids.includes(student), "pending student profile must be hidden from verified students");
});

// ---------- Campus scoping (migration 0007) ----------
test("verified student at another college cannot see a campus-A post", async () => {
  const rows = await asUser(db, otherVerified, async (c) => (await c.query("select id from public.posts where id=$1", [postId])).rows);
  assert.equal(rows.length, 0);
});

test("verified student at another college cannot like or comment on a campus-A post", async () => {
  await asUser(db, otherVerified, async (c) => {
    assert.ok(await fails(c, "insert into public.post_likes(post_id,user_id) values ($1,$2)", [postId, otherVerified]));
    assert.ok(await fails(c, "insert into public.post_comments(post_id,user_id,body) values ($1,$2,'hi')", [postId, otherVerified]));
  });
});

test("verified student at the same college sees the post", async () => {
  const sameCollege = await createUser(db, { name: "Classmate", college: "Campus A", verified: true });
  const rows = await asUser(db, sameCollege, async (c) => (await c.query("select id from public.posts where id=$1", [postId])).rows);
  assert.equal(rows.length, 1);
});

test("a verified student with no college sees no campus posts from others", async () => {
  const orphan = await createUser(db, { name: "No college", college: "", verified: true });
  await db.query("update public.profiles set college_id = null where id = $1", [orphan]);
  const rows = await asUser(db, orphan, async (c) => (await c.query("select id from public.posts")).rows);
  assert.equal(rows.length, 0);
});

// ---------- Least privilege (migration 0008) ----------
test("authenticated users cannot TRUNCATE any public table", async () => {
  const err = await asUser(db, verified, (c) => fails(c, "truncate public.posts"));
  assert.match(err ?? "", /permission denied/);
});

test("authenticated users have no table privilege on the verification audit log", async () => {
  const { rows } = await db.query(
    "select has_table_privilege('authenticated','public.student_verification_audit','SELECT') as s, has_table_privilege('authenticated','public.student_verification_audit','INSERT') as i");
  assert.equal(rows[0].s, false);
  assert.equal(rows[0].i, false);
});

test("trigger and review functions are not executable by app roles", async () => {
  const { rows } = await db.query(`select
    has_function_privilege('authenticated','public.handle_new_campusly_user()','EXECUTE') as trig_auth,
    has_function_privilege('anon','public.handle_new_campusly_user()','EXECUTE') as trig_anon`);
  assert.equal(rows[0].trig_auth, false);
  assert.equal(rows[0].trig_anon, false);
});

test("campus events are limited to the viewer's college", async () => {
  const { rows: [{ id: campusA }] } = await db.query("select college_id as id from public.profiles where id=$1", [verified]);
  const { rows: [{ id: campusB }] } = await db.query("select college_id as id from public.profiles where id=$1", [otherVerified]);
  await db.query("insert into public.campus_events(college_id,title,starts_at) values ($1,'A event',now()), ($2,'B event',now())", [campusA, campusB]);
  const titles = await asUser(db, verified, async (c) => (await c.query("select title from public.campus_events order by title")).rows.map((r) => r.title));
  assert.deepEqual(titles, ["A event"]);
});

// ---------- Self-review block (migration 0009) ----------
test("an administrator cannot approve their own verification request", async () => {
  const { rows: [{ id: ownId }] } = await db.query(
    "insert into public.student_verifications(user_id,document_path,document_type,status) values ($1,$2,'college_id','pending') returning id",
    [admin, `${admin}/self.pdf`]);
  await db.query("begin");
  try {
    await assert.rejects(
      db.query("select public.admin_review_student_verification($1,$2,'approved',null)", [ownId, admin]),
      /cannot review their own/);
  } finally { await db.query("rollback"); }
});

// ---------- Comment replies (migration 0011) ----------
test("a reply to a comment on the same post is allowed", async () => {
  const { rows: [{ id: postA }] } = await db.query("insert into public.posts(user_id,content) values ($1,'reply target A') returning id", [verified]);
  const { rows: [{ id: parentA }] } = await db.query("insert into public.post_comments(post_id,user_id,body) values ($1,$2,'parent') returning id", [postA, verified]);
  const classmate = await createUser(db, { name: "Reply Classmate", college: "Campus A", verified: true });
  const err = await asUser(db, classmate, (c) => fails(c,
    "insert into public.post_comments(post_id,user_id,body,parent_id) values ($1,$2,'reply',$3)", [postA, classmate, parentA]));
  assert.equal(err, null);
});

test("a reply cannot point at a comment on a different post", async () => {
  const { rows: [{ id: postB }] } = await db.query("insert into public.posts(user_id,content) values ($1,'reply target B') returning id", [verified]);
  const { rows: [{ id: parentOnA }] } = await db.query(
    "insert into public.post_comments(post_id,user_id,body) select id,$1,'other' from public.posts where content='reply target A' returning id", [verified]);
  const err = await asUser(db, verified, (c) => fails(c,
    "insert into public.post_comments(post_id,user_id,body,parent_id) values ($1,$2,'bad reply',$3)", [postB, verified, parentOnA]));
  assert.ok(err, "expected the reply to be refused");
});

test("deleting a parent comment removes its replies", async () => {
  const { rows: [{ id: postC }] } = await db.query("insert into public.posts(user_id,content) values ($1,'cascade target') returning id", [verified]);
  const { rows: [{ id: parent }] } = await db.query("insert into public.post_comments(post_id,user_id,body) values ($1,$2,'p') returning id", [postC, verified]);
  await db.query("insert into public.post_comments(post_id,user_id,body,parent_id) values ($1,$2,'r',$3)", [postC, verified, parent]);
  await db.query("delete from public.post_comments where id = $1", [parent]);
  const { rows } = await db.query("select count(*)::int as n from public.post_comments where post_id = $1", [postC]);
  assert.equal(rows[0].n, 0);
});

// ---------- Friends and blocking (migration 0012) ----------
test("verified students can send a friend request, and it stays pending", async () => {
  const a = await createUser(db, { name: "Friend A", college: "Campus F", verified: true });
  const b = await createUser(db, { name: "Friend B", college: "Campus F", verified: true });
  const status = await asUser(db, a, async (c) => {
    await c.query("insert into public.friendships(requester_id,addressee_id) values ($1,$2)", [a, b]);
    return (await c.query("select status from public.friendships where requester_id=$1 and addressee_id=$2", [a, b])).rows[0].status;
  });
  assert.equal(status, "pending");
});

test("unverified students cannot send friend requests", async () => {
  const b = await createUser(db, { name: "Target", college: "Campus F", verified: true });
  const err = await asUser(db, unverified, (c) => fails(c,
    "insert into public.friendships(requester_id,addressee_id) values ($1,$2)", [unverified, b]));
  assert.ok(err);
});

test("a duplicate request in either direction is refused", async () => {
  const a = await createUser(db, { name: "Dup A", college: "Campus D", verified: true });
  const b = await createUser(db, { name: "Dup B", college: "Campus D", verified: true });
  await db.query("insert into public.friendships(requester_id,addressee_id) values ($1,$2)", [a, b]);
  const reverse = await asUser(db, b, (c) => fails(c,
    "insert into public.friendships(requester_id,addressee_id) values ($1,$2)", [b, a]));
  assert.ok(reverse, "reverse duplicate should be refused");
});

test("a student cannot send a friend request to themselves", async () => {
  const a = await createUser(db, { name: "Self", college: "Campus S", verified: true });
  const err = await asUser(db, a, (c) => fails(c,
    "insert into public.friendships(requester_id,addressee_id) values ($1,$1)", [a]));
  assert.ok(err);
});

test("only the addressee can accept a request", async () => {
  const a = await createUser(db, { name: "Acc A", college: "Campus X", verified: true });
  const b = await createUser(db, { name: "Acc B", college: "Campus X", verified: true });
  const { rows: [{ id }] } = await db.query("insert into public.friendships(requester_id,addressee_id) values ($1,$2) returning id", [a, b]);
  const requesterAccepts = await asUser(db, a, async (c) =>
    (await c.query("update public.friendships set status='accepted', responded_at=now() where id=$1 returning id", [id])).rowCount);
  assert.equal(requesterAccepts, 0);
  const addresseeAccepts = await asUser(db, b, async (c) =>
    (await c.query("update public.friendships set status='accepted', responded_at=now() where id=$1 returning id", [id])).rowCount);
  assert.equal(addresseeAccepts, 1);
});

test("a third party cannot see someone else's friendship", async () => {
  const a = await createUser(db, { name: "Pri A", college: "Campus P", verified: true });
  const b = await createUser(db, { name: "Pri B", college: "Campus P", verified: true });
  const c3 = await createUser(db, { name: "Pri C", college: "Campus P", verified: true });
  await db.query("insert into public.friendships(requester_id,addressee_id) values ($1,$2)", [a, b]);
  const rows = await asUser(db, c3, async (c) => (await c.query("select id from public.friendships where requester_id=$1", [a])).rows);
  assert.equal(rows.length, 0);
});

test("blocking removes an existing friendship and stops new requests", async () => {
  const a = await createUser(db, { name: "Blk A", college: "Campus B", verified: true });
  const b = await createUser(db, { name: "Blk B", college: "Campus B", verified: true });
  await db.query("insert into public.friendships(requester_id,addressee_id,status,responded_at) values ($1,$2,'accepted',now())", [a, b]);
  await asUser(db, a, (c) => c.query("insert into public.user_blocks(blocker_id,blocked_id) values ($1,$2)", [a, b]), { commit: true });
  const { rows } = await db.query("select id from public.friendships where requester_id=$1 and addressee_id=$2", [a, b]);
  assert.equal(rows.length, 0, "friendship should be removed when blocked");
  const err = await asUser(db, b, (c) => fails(c,
    "insert into public.friendships(requester_id,addressee_id) values ($1,$2)", [b, a]));
  assert.ok(err, "blocked pair cannot request each other");
  await db.query("delete from public.user_blocks where blocker_id=$1 and blocked_id=$2", [a, b]);
});

test("a blocked user's posts are hidden in both directions", async () => {
  const a = await createUser(db, { name: "Post A", college: "Campus PB", verified: true });
  const b = await createUser(db, { name: "Post B", college: "Campus PB", verified: true });
  const { rows: [{ id: postId }] } = await db.query("insert into public.posts(user_id,content) values ($1,'blocked content') returning id", [a]);
  await db.query("insert into public.user_blocks(blocker_id,blocked_id) values ($1,$2)", [a, b]);
  const seenByB = await asUser(db, b, async (c) => (await c.query("select id from public.posts where id=$1", [postId])).rows);
  assert.equal(seenByB.length, 0, "blocked viewer must not see the blocker's posts");
  const seenByA = await asUser(db, a, async (c) => (await c.query("select id from public.posts where id=$1", [postId])).rows);
  assert.equal(seenByA.length, 1, "author still sees their own post");
});

test("users cannot read other users' block lists", async () => {
  const a = await createUser(db, { name: "BL A", college: "Campus BL", verified: true });
  const b = await createUser(db, { name: "BL B", college: "Campus BL", verified: true });
  await db.query("insert into public.user_blocks(blocker_id,blocked_id) values ($1,$2)", [b, a]);
  const rows = await asUser(db, a, async (c) => (await c.query("select blocker_id from public.user_blocks")).rows);
  assert.equal(rows.length, 0);
});

// ---------- Notifications (migration 0013) ----------
test("a like on a post notifies its author, not the liker", async () => {
  const author = await createUser(db, { name: "Note Author", college: "Campus N", verified: true });
  const liker = await createUser(db, { name: "Note Liker", college: "Campus N", verified: true });
  const { rows: [{ id: postId }] } = await db.query("insert into public.posts(user_id,content) values ($1,'notify me') returning id", [author]);
  await db.query("insert into public.post_likes(post_id,user_id) values ($1,$2)", [postId, liker]);
  const { rows } = await db.query("select kind from public.notifications where recipient_id=$1", [author]);
  assert.deepEqual(rows.map((r) => r.kind), ["post_like"]);
  const self = await db.query("select count(*)::int as n from public.notifications where recipient_id=$1 and actor_id=$1", [author]);
  assert.equal(self.rows[0].n, 0);
});

test("a friend request and its acceptance each notify the right person", async () => {
  const a = await createUser(db, { name: "Note A", college: "Campus NF", verified: true });
  const b = await createUser(db, { name: "Note B", college: "Campus NF", verified: true });
  const { rows: [{ id }] } = await db.query("insert into public.friendships(requester_id,addressee_id) values ($1,$2) returning id", [a, b]);
  await db.query("update public.friendships set status='accepted', responded_at=now() where id=$1", [id]);
  const toB = await db.query("select kind from public.notifications where recipient_id=$1 and actor_id=$2", [b, a]);
  assert.deepEqual(toB.rows.map((r) => r.kind), ["friend_request"]);
  const toA = await db.query("select kind from public.notifications where recipient_id=$1 and actor_id=$2", [a, b]);
  assert.deepEqual(toA.rows.map((r) => r.kind), ["friend_accepted"]);
});

test("a reply notifies the parent comment's author", async () => {
  const postOwner = await createUser(db, { name: "Note Owner", college: "Campus NR", verified: true });
  const commenter = await createUser(db, { name: "Note Commenter", college: "Campus NR", verified: true });
  const replier = await createUser(db, { name: "Note Replier", college: "Campus NR", verified: true });
  const { rows: [{ id: postId }] } = await db.query("insert into public.posts(user_id,content) values ($1,'thread') returning id", [postOwner]);
  const { rows: [{ id: parent }] } = await db.query("insert into public.post_comments(post_id,user_id,body) values ($1,$2,'top') returning id", [postId, commenter]);
  await db.query("insert into public.post_comments(post_id,user_id,body,parent_id) values ($1,$2,'reply',$3)", [postId, replier, parent]);
  const { rows } = await db.query("select kind from public.notifications where recipient_id=$1 and actor_id=$2", [commenter, replier]);
  assert.deepEqual(rows.map((r) => r.kind), ["comment_reply"]);
});

test("blocked users generate no notifications", async () => {
  const author = await createUser(db, { name: "Blocked Author", college: "Campus NB", verified: true });
  const liker = await createUser(db, { name: "Blocked Liker", college: "Campus NB", verified: true });
  await db.query("insert into public.user_blocks(blocker_id,blocked_id) values ($1,$2)", [author, liker]);
  const { rows: [{ id: postId }] } = await db.query("insert into public.posts(user_id,content) values ($1,'quiet') returning id", [author]);
  await db.query("insert into public.post_likes(post_id,user_id) values ($1,$2)", [postId, liker]);
  const { rows } = await db.query("select count(*)::int as n from public.notifications where recipient_id=$1", [author]);
  assert.equal(rows[0].n, 0);
});

test("users read only their own notifications and cannot create them", async () => {
  const author = await createUser(db, { name: "Read Author", college: "Campus NRd", verified: true });
  const other = await createUser(db, { name: "Read Other", college: "Campus NRd", verified: true });
  const { rows: [{ id: postId }] } = await db.query("insert into public.posts(user_id,content) values ($1,'x') returning id", [author]);
  await db.query("insert into public.post_likes(post_id,user_id) values ($1,$2)", [postId, other]);
  const seenByOther = await asUser(db, other, async (c) => (await c.query("select id from public.notifications")).rows);
  assert.equal(seenByOther.length, 0);
  const forged = await asUser(db, other, (c) => fails(c,
    "insert into public.notifications(recipient_id,actor_id,kind) values ($1,$2,'post_like')", [author, other]));
  assert.ok(forged, "direct inserts must be refused");
});

test("a recipient can mark their notification read, but not change other fields", async () => {
  const author = await createUser(db, { name: "Mark Author", college: "Campus NM", verified: true });
  const liker = await createUser(db, { name: "Mark Liker", college: "Campus NM", verified: true });
  const { rows: [{ id: postId }] } = await db.query("insert into public.posts(user_id,content) values ($1,'m') returning id", [author]);
  await db.query("insert into public.post_likes(post_id,user_id) values ($1,$2)", [postId, liker]);
  const { rows: [{ id: nid }] } = await db.query("select id from public.notifications where recipient_id=$1", [author]);
  const marked = await asUser(db, author, async (c) =>
    (await c.query("update public.notifications set read_at=now() where id=$1 returning id", [nid])).rowCount);
  assert.equal(marked, 1);
  const changeKind = await asUser(db, author, (c) => fails(c,
    "update public.notifications set kind='friend_request' where id=$1", [nid]));
  assert.match(changeKind ?? "", /permission denied/);
});

// ---------- Friends can see each other's posts (migration 0014) ----------
test("a friend at a different college can see the post", async () => {
  const author = await createUser(db, { name: "Fp Author", college: "Campus FP1", verified: true });
  const friend = await createUser(db, { name: "Fp Friend", college: "Campus FP2", verified: true });
  const { rows: [{ id: postId }] } = await db.query("insert into public.posts(user_id,content) values ($1,'for friends') returning id", [author]);
  await db.query("insert into public.friendships(requester_id,addressee_id,status,responded_at) values ($1,$2,'accepted',now())", [author, friend]);
  const seen = await asUser(db, friend, async (c) => (await c.query("select id from public.posts where id=$1", [postId])).rows);
  assert.equal(seen.length, 1);
});

test("a non-friend at a different college still cannot see the post", async () => {
  const author = await createUser(db, { name: "Fn Author", college: "Campus FN1", verified: true });
  const stranger = await createUser(db, { name: "Fn Stranger", college: "Campus FN2", verified: true });
  const { rows: [{ id: postId }] } = await db.query("insert into public.posts(user_id,content) values ($1,'private') returning id", [author]);
  const seen = await asUser(db, stranger, async (c) => (await c.query("select id from public.posts where id=$1", [postId])).rows);
  assert.equal(seen.length, 0);
});

test("a pending request does not grant access to posts", async () => {
  const author = await createUser(db, { name: "Pp Author", college: "Campus PP1", verified: true });
  const requester = await createUser(db, { name: "Pp Requester", college: "Campus PP2", verified: true });
  const { rows: [{ id: postId }] } = await db.query("insert into public.posts(user_id,content) values ($1,'pending') returning id", [author]);
  await db.query("insert into public.friendships(requester_id,addressee_id) values ($1,$2)", [requester, author]);
  const seen = await asUser(db, requester, async (c) => (await c.query("select id from public.posts where id=$1", [postId])).rows);
  assert.equal(seen.length, 0);
});

test("blocking overrides friendship for posts", async () => {
  const author = await createUser(db, { name: "Bf Author", college: "Campus BF1", verified: true });
  const friend = await createUser(db, { name: "Bf Friend", college: "Campus BF2", verified: true });
  const { rows: [{ id: postId }] } = await db.query("insert into public.posts(user_id,content) values ($1,'blocked friend') returning id", [author]);
  await db.query("insert into public.friendships(requester_id,addressee_id,status,responded_at) values ($1,$2,'accepted',now())", [author, friend]);
  await db.query("insert into public.user_blocks(blocker_id,blocked_id) values ($1,$2)", [friend, author]);
  const seen = await asUser(db, friend, async (c) => (await c.query("select id from public.posts where id=$1", [postId])).rows);
  assert.equal(seen.length, 0);
});

// ---------- Hardening and stories (migration 0015) ----------
test("a student cannot have two pending verification requests", async () => {
  const u = await createUser(db, { name: "Pending Twice" });
  await db.query("insert into public.student_verifications(user_id,document_path,document_type) values ($1,$2,'college_id')", [u, `${u}/a.pdf`]);
  const err = await asUser(db, u, (c) => fails(c,
    "insert into public.student_verifications(user_id,document_path,document_type,status) values ($1,$2,'college_id','pending')", [u, `${u}/b.pdf`]));
  assert.ok(err, "second pending request should be refused");
});

test("authors can edit post text but not the creation date", async () => {
  const a = await createUser(db, { name: "Edit Author", college: "Campus E", verified: true });
  const { rows: [{ id }] } = await db.query("insert into public.posts(user_id,content) values ($1,'before') returning id", [a]);
  const edited = await asUser(db, a, async (c) =>
    (await c.query("update public.posts set content='after' where id=$1 returning content", [id])).rows[0].content);
  assert.equal(edited, "after");
  const dateChange = await asUser(db, a, (c) => fails(c, "update public.posts set created_at = now() - interval '9 days' where id=$1", [id]));
  assert.match(dateChange ?? "", /permission denied/);
});

test("posting more than 30 times in an hour is refused", async () => {
  const a = await createUser(db, { name: "Spammer", college: "Campus SP", verified: true });
  for (let i = 0; i < 30; i += 1) await db.query("insert into public.posts(user_id,content) values ($1,$2)", [a, `post ${i}`]);
  const err = await asUser(db, a, (c) => fails(c, "insert into public.posts(user_id,content) values ($1,'one too many')", [a]));
  assert.match(err ?? "", /too quickly/);
});

test("media follows visibility: same college and friends see it, strangers and blocked users do not", async () => {
  const owner = await createUser(db, { name: "Media Owner", college: "Campus M1", verified: true });
  const classmate = await createUser(db, { name: "Media Classmate", college: "Campus M1", verified: true });
  const stranger = await createUser(db, { name: "Media Stranger", college: "Campus M2", verified: true });
  const friend = await createUser(db, { name: "Media Friend", college: "Campus M3", verified: true });
  await db.query("insert into storage.objects(bucket_id,name,owner) values ('campus-media',$1,$2)", [`${owner}/photo.png`, owner]);
  const count = (uid) => asUser(db, uid, async (c) => (await c.query("select name from storage.objects where bucket_id='campus-media'")).rows.length);
  assert.equal(await count(owner), 1);
  assert.equal(await count(classmate), 1);
  assert.equal(await count(stranger), 0);
  assert.equal(await count(friend), 0);
  await db.query("insert into public.friendships(requester_id,addressee_id,status,responded_at) values ($1,$2,'accepted',now())", [owner, friend]);
  assert.equal(await count(friend), 1);
  await db.query("insert into public.user_blocks(blocker_id,blocked_id) values ($1,$2)", [owner, classmate]);
  assert.equal(await count(classmate), 0);
});

test("story reactions: visible story can be reacted to, others cannot", async () => {
  const owner = await createUser(db, { name: "Story Owner", college: "Campus ST1", verified: true });
  const classmate = await createUser(db, { name: "Story Classmate", college: "Campus ST1", verified: true });
  const stranger = await createUser(db, { name: "Story Stranger", college: "Campus ST2", verified: true });
  const { rows: [{ id: storyId }] } = await db.query(
    "insert into public.stories(user_id,image_path,media_type) values ($1,$2,'video') returning id", [owner, `${owner}/clip.mp4`]);
  const ok = await asUser(db, classmate, (c) => fails(c, "insert into public.story_reactions(story_id,user_id,emoji) values ($1,$2,'🔥')", [storyId, classmate]));
  assert.equal(ok, null);
  const refused = await asUser(db, stranger, (c) => fails(c, "insert into public.story_reactions(story_id,user_id,emoji) values ($1,$2,'🔥')", [storyId, stranger]));
  assert.ok(refused);
});

// ---------- Profile photos, privacy and suspension (migration 0016) ----------
test("students cannot read or write suspension fields", async () => {
  const u = await createUser(db, { name: "Susp Reader", college: "Campus SU", verified: true });
  const read = await asUser(db, u, (c) => fails(c, "select suspended_at from public.profiles where id=$1", [u]));
  assert.match(read ?? "", /permission denied/);
  const write = await asUser(db, u, (c) => fails(c, "update public.profiles set suspended_at = null where id=$1", [u]));
  assert.match(write ?? "", /permission denied/);
});

test("a student can set their own avatar and privacy", async () => {
  const u = await createUser(db, { name: "Avatar Owner", college: "Campus AV", verified: true });
  const rows = await asUser(db, u, async (c) =>
    (await c.query("update public.profiles set avatar_path=$2, is_private=true where id=$1 returning id", [u, `${u}/avatar.png`])).rowCount);
  assert.equal(rows, 1);
});

test("a private account's posts are hidden from college mates but visible to friends", async () => {
  const owner = await createUser(db, { name: "Private Owner", college: "Campus PV", verified: true });
  const mate = await createUser(db, { name: "Private Mate", college: "Campus PV", verified: true });
  const friend = await createUser(db, { name: "Private Friend", college: "Campus PV", verified: true });
  await db.query("update public.profiles set is_private = true where id=$1", [owner]);
  const { rows: [{ id: postId }] } = await db.query("insert into public.posts(user_id,content) values ($1,'private post') returning id", [owner]);
  const seen = (uid) => asUser(db, uid, async (c) => (await c.query("select id from public.posts where id=$1", [postId])).rows.length);
  assert.equal(await seen(mate), 0);
  await db.query("insert into public.friendships(requester_id,addressee_id,status,responded_at) values ($1,$2,'accepted',now())", [owner, friend]);
  assert.equal(await seen(friend), 1);
  assert.equal(await seen(owner), 1);
});

test("a suspended account loses access and its posts disappear for others", async () => {
  const author = await createUser(db, { name: "Susp Author", college: "Campus SX", verified: true });
  const mate = await createUser(db, { name: "Susp Mate", college: "Campus SX", verified: true });
  const { rows: [{ id: postId }] } = await db.query("insert into public.posts(user_id,content) values ($1,'before ban') returning id", [author]);
  assert.equal(await asUser(db, mate, async (c) => (await c.query("select id from public.posts where id=$1", [postId])).rows.length), 1);
  await db.query("update public.profiles set suspended_at = now(), suspended_reason='test' where id=$1", [author]);
  assert.equal(await asUser(db, mate, async (c) => (await c.query("select id from public.posts where id=$1", [postId])).rows.length), 0);
  assert.equal(await asUser(db, author, async (c) => (await c.query("select id from public.posts")).rows.length), 0);
  assert.equal(await asUser(db, author, async (c) => (await c.query("select public.am_i_suspended() as s")).rows[0].s), true);
  const post = await asUser(db, author, (c) => fails(c, "insert into public.posts(user_id,content) values ($1,'still here')", [author]));
  assert.ok(post, "a suspended account cannot post");
});

test("profile-media: verified students read it, only the owner uploads", async () => {
  const owner = await createUser(db, { name: "Pm Owner", college: "Campus PM", verified: true });
  const other = await createUser(db, { name: "Pm Other", college: "Campus PM2", verified: true });
  await db.query("insert into storage.objects(bucket_id,name,owner) values ('profile-media',$1,$2)", [`${owner}/avatar.png`, owner]);
  const seen = await asUser(db, other, async (c) => (await c.query("select name from storage.objects where bucket_id='profile-media'")).rows.length);
  assert.equal(seen, 1);
  const forged = await asUser(db, other, (c) => fails(c, "insert into storage.objects(bucket_id,name,owner) values ('profile-media',$1,$2)", [`${owner}/evil.png`, other]));
  assert.ok(forged, "uploading into another student's folder must be refused");
});

// ---------- Messaging (migration 0017) ----------
const rpc = (db, uid, sql, params = []) => asUser(db, uid, async (c) => (await c.query(sql, params)).rows[0], { commit: true });

test("two students at the same college can start one direct conversation, and it is reused", async () => {
  const a = await createUser(db, { name: "Dm A", college: "Campus DM", verified: true });
  const b = await createUser(db, { name: "Dm B", college: "Campus DM", verified: true });
  const first = await rpc(db, a, "select public.start_direct_conversation($1) as id", [b]);
  const again = await rpc(db, b, "select public.start_direct_conversation($1) as id", [a]);
  assert.equal(first.id, again.id);
});

test("students at different colleges who are not friends cannot message each other", async () => {
  const a = await createUser(db, { name: "Far A", college: "Campus FA1", verified: true });
  const b = await createUser(db, { name: "Far B", college: "Campus FA2", verified: true });
  const err = await asUser(db, a, (c) => fails(c, "select public.start_direct_conversation($1)", [b]));
  assert.match(err ?? "", /college or your friends/);
  await db.query("insert into public.friendships(requester_id,addressee_id,status,responded_at) values ($1,$2,'accepted',now())", [a, b]);
  const ok = await asUser(db, a, (c) => fails(c, "select public.start_direct_conversation($1)", [b]));
  assert.equal(ok, null);
});

test("blocked and unverified students cannot start a conversation", async () => {
  const a = await createUser(db, { name: "Bl A", college: "Campus BL9", verified: true });
  const b = await createUser(db, { name: "Bl B", college: "Campus BL9", verified: true });
  await db.query("insert into public.user_blocks(blocker_id,blocked_id) values ($1,$2)", [a, b]);
  assert.match(await asUser(db, b, (c) => fails(c, "select public.start_direct_conversation($1)", [a])) ?? "", /cannot message/);
  assert.match(await asUser(db, unverified, (c) => fails(c, "select public.start_direct_conversation($1)", [a])) ?? "", /verified students/);
});

test("only members can read or send messages, and senders cannot be forged", async () => {
  const a = await createUser(db, { name: "Msg A", college: "Campus MS", verified: true });
  const b = await createUser(db, { name: "Msg B", college: "Campus MS", verified: true });
  const outsider = await createUser(db, { name: "Msg Outsider", college: "Campus MS", verified: true });
  const { id: conv } = await rpc(db, a, "select public.start_direct_conversation($1) as id", [b]);
  await asUser(db, a, (c) => c.query("insert into public.messages(conversation_id,sender_id,body) values ($1,$2,'hello b')", [conv, a]), { commit: true });
  assert.equal(await asUser(db, b, async (c) => (await c.query("select body from public.messages where conversation_id=$1", [conv])).rows.length), 1);
  assert.equal(await asUser(db, outsider, async (c) => (await c.query("select body from public.messages")).rows.length), 0);
  assert.ok(await asUser(db, outsider, (c) => fails(c, "insert into public.messages(conversation_id,sender_id,body) values ($1,$2,'intrude')", [conv, outsider])));
  assert.ok(await asUser(db, a, (c) => fails(c, "insert into public.messages(conversation_id,sender_id,body) values ($1,$2,'forged')", [conv, b])));
  assert.equal(await asUser(db, outsider, async (c) => (await c.query("select id from public.conversations")).rows.length), 0);
});

test("unread counts, read receipts and a single message notification", async () => {
  const a = await createUser(db, { name: "Rd A", college: "Campus RD", verified: true });
  const b = await createUser(db, { name: "Rd B", college: "Campus RD", verified: true });
  const { id: conv } = await rpc(db, a, "select public.start_direct_conversation($1) as id", [b]);
  for (const text of ["one", "two", "three"]) {
    await asUser(db, a, (c) => c.query("insert into public.messages(conversation_id,sender_id,body) values ($1,$2,$3)", [conv, a, text]), { commit: true });
  }
  const unread = await asUser(db, b, async (c) => (await c.query("select public.unread_message_count() as n")).rows[0].n);
  assert.equal(unread, 3);
  const notes = await db.query("select count(*)::int as n from public.notifications where recipient_id=$1 and kind='message'", [b]);
  assert.equal(notes.rows[0].n, 1, "only one unread message notification per conversation");
  await asUser(db, b, (c) => c.query("select public.mark_conversation_read($1)", [conv]), { commit: true });
  assert.equal(await asUser(db, b, async (c) => (await c.query("select public.unread_message_count() as n")).rows[0].n), 0);
});

test("a blocked student cannot keep sending in a direct conversation", async () => {
  const a = await createUser(db, { name: "Kb A", college: "Campus KB", verified: true });
  const b = await createUser(db, { name: "Kb B", college: "Campus KB", verified: true });
  const { id: conv } = await rpc(db, a, "select public.start_direct_conversation($1) as id", [b]);
  await db.query("insert into public.user_blocks(blocker_id,blocked_id) values ($1,$2)", [a, b]);
  assert.ok(await asUser(db, b, (c) => fails(c, "insert into public.messages(conversation_id,sender_id,body) values ($1,$2,'still here')", [conv, b])));
});

test("group conversations: friends only, members only", async () => {
  const owner = await createUser(db, { name: "Grp Owner", college: "Campus GR", verified: true });
  const friend = await createUser(db, { name: "Grp Friend", college: "Campus GR", verified: true });
  const stranger = await createUser(db, { name: "Grp Stranger", college: "Campus GR", verified: true });
  await db.query("insert into public.friendships(requester_id,addressee_id,status,responded_at) values ($1,$2,'accepted',now())", [owner, friend]);
  assert.match(await asUser(db, owner, (c) => fails(c, "select public.create_group_conversation('Study group', $1::uuid[])", [[stranger]])) ?? "", /only add your friends/);
  const { id: conv } = await rpc(db, owner, "select public.create_group_conversation('Study group', $1::uuid[]) as id", [[friend]]);
  await asUser(db, friend, (c) => c.query("insert into public.messages(conversation_id,sender_id,body) values ($1,$2,'hi all')", [conv, friend]), { commit: true });
  assert.equal(await asUser(db, owner, async (c) => (await c.query("select id from public.messages where conversation_id=$1", [conv])).rows.length), 1);
  assert.equal(await asUser(db, stranger, async (c) => (await c.query("select id from public.messages")).rows.length), 0);
  assert.equal(await asUser(db, owner, async (c) => (await c.query("select user_id from public.conversation_members where conversation_id=$1", [conv])).rows.length), 2);
});

test("chat attachments are readable only by conversation members", async () => {
  const a = await createUser(db, { name: "Att A", college: "Campus AT", verified: true });
  const b = await createUser(db, { name: "Att B", college: "Campus AT", verified: true });
  const outsider = await createUser(db, { name: "Att Out", college: "Campus AT", verified: true });
  const { id: conv } = await rpc(db, a, "select public.start_direct_conversation($1) as id", [b]);
  await db.query("insert into storage.objects(bucket_id,name,owner) values ('chat-media',$1,$2)", [`${conv}/photo.png`, a]);
  const count = (uid) => asUser(db, uid, async (c) => (await c.query("select name from storage.objects where bucket_id='chat-media'")).rows.length);
  assert.equal(await count(b), 1);
  assert.equal(await count(outsider), 0);
});

// ---------- Communities (migration 0018) ----------
async function communityFixture(label) {
  const college = `Campus C-${label}`;
  const admin = await createUser(db, { name: `${label} Admin`, college, verified: true });
  const mate = await createUser(db, { name: `${label} Mate`, college, verified: true });
  const other = await createUser(db, { name: `${label} Other`, college: `Campus C-${label}-other`, verified: true });
  const { id } = await rpc(db, admin, "select public.create_community('club', $1, 'A test club') as id", [`${label} club`]);
  return { admin, mate, other, id };
}

test("students see and join communities at their own college only", async () => {
  const { admin, mate, other, id } = await communityFixture("c1");
  assert.equal(await asUser(db, mate, async (c) => (await c.query("select id from public.communities where id=$1", [id])).rows.length), 1);
  assert.equal(await asUser(db, other, async (c) => (await c.query("select id from public.communities where id=$1", [id])).rows.length), 0);
  assert.match(await asUser(db, other, (c) => fails(c, "select public.join_community($1)", [id])) ?? "", /not available/);
  await rpc(db, mate, "select public.join_community($1) as j", [id]);
  assert.equal(await asUser(db, admin, async (c) => (await c.query("select user_id from public.community_members where community_id=$1", [id])).rows.length), 2);
});

test("community posts are visible to members only", async () => {
  const { admin, mate, id } = await communityFixture("c2");
  const outsider = await createUser(db, { name: "c2 Outsider", college: "Campus C-c2", verified: true });
  await asUser(db, admin, (c) => c.query("insert into public.posts(user_id,content,community_id) values ($1,'members only',$2)", [admin, id]), { commit: true });
  const seen = (uid) => asUser(db, uid, async (c) => (await c.query("select id from public.posts where community_id=$1", [id])).rows.length);
  assert.equal(await seen(admin), 1);
  assert.equal(await seen(mate), 0, "a classmate who has not joined must not see community posts");
  assert.equal(await seen(outsider), 0);
  await rpc(db, mate, "select public.join_community($1) as j", [id]);
  assert.equal(await seen(mate), 1);
});

test("non-members cannot post into a community, and only staff can post announcements", async () => {
  const { admin, mate, id } = await communityFixture("c3");
  assert.ok(await asUser(db, mate, (c) => fails(c, "insert into public.posts(user_id,content,community_id) values ($1,'sneaky',$2)", [mate, id])));
  await rpc(db, mate, "select public.join_community($1) as j", [id]);
  assert.equal(await asUser(db, mate, (c) => fails(c, "insert into public.posts(user_id,content,community_id) values ($1,'hello',$2)", [mate, id])), null);
  assert.ok(await asUser(db, mate, (c) => fails(c, "insert into public.posts(user_id,content,community_id,is_announcement) values ($1,'notice',$2,true)", [mate, id])));
  await asUser(db, admin, (c) => c.query("insert into public.posts(user_id,content,community_id,is_announcement) values ($1,'Meeting at 5',$2,true)", [admin, id]), { commit: true });
  const note = await db.query("select count(*)::int as n from public.notifications where recipient_id=$1 and kind='community_announcement'", [mate]);
  assert.equal(note.rows[0].n, 1);
});

test("moderators can delete members' posts, regular members cannot", async () => {
  const { admin, mate, id } = await communityFixture("c4");
  const third = await createUser(db, { name: "c4 Third", college: "Campus C-c4", verified: true });
  await rpc(db, mate, "select public.join_community($1) as j", [id]);
  await rpc(db, third, "select public.join_community($1) as j", [id]);
  const { rows: [{ id: postId }] } = await db.query("insert into public.posts(user_id,content,community_id) values ($1,'to remove',$2) returning id", [third, id]);
  assert.equal(await asUser(db, mate, async (c) => (await c.query("delete from public.posts where id=$1 returning id", [postId])).rowCount), 0);
  await rpc(db, admin, "select public.set_member_role($1,$2,'moderator') as r", [id, mate]);
  assert.equal(await asUser(db, mate, async (c) => (await c.query("delete from public.posts where id=$1 returning id", [postId])).rowCount), 1);
});

test("only admins change roles; the last admin cannot leave; moderators cannot remove admins", async () => {
  const { admin, mate, id } = await communityFixture("c5");
  await rpc(db, mate, "select public.join_community($1) as j", [id]);
  assert.match(await asUser(db, mate, (c) => fails(c, "select public.set_member_role($1,$2,'admin')", [id, mate])) ?? "", /Only community admins/);
  assert.match(await asUser(db, admin, (c) => fails(c, "select public.leave_community($1)", [id])) ?? "", /another member an admin/);
  await rpc(db, admin, "select public.set_member_role($1,$2,'moderator') as r", [id, mate]);
  assert.match(await asUser(db, mate, (c) => fails(c, "select public.remove_community_member($1,$2)", [id, admin])) ?? "", /cannot remove/);
  await rpc(db, admin, "select public.set_member_role($1,$2,'admin') as r", [id, mate]);
  assert.equal(await asUser(db, admin, (c) => fails(c, "select public.leave_community($1)", [id])), null);
});

test("students cannot write community tables directly", async () => {
  const { mate, id } = await communityFixture("c6");
  assert.ok(await asUser(db, mate, (c) => fails(c, "insert into public.community_members(community_id,user_id,role) values ($1,$2,'admin')", [id, mate])));
  assert.ok(await asUser(db, mate, (c) => fails(c, "insert into public.communities(college_id,kind,name,created_by) select college_id,'club','Rogue',$1 from public.profiles where id=$1", [mate])));
});

// ---------- Events (migration 0019) ----------
async function eventFixture(label) {
  const college = `Campus E-${label}`;
  const organizer = await createUser(db, { name: `${label} Organizer`, college, verified: true });
  const mate = await createUser(db, { name: `${label} Mate`, college, verified: true });
  const other = await createUser(db, { name: `${label} Other`, college: `${college}-other`, verified: true });
  const { rows: [{ college_id }] } = await db.query("select college_id from public.profiles where id=$1", [organizer]);
  const { id } = await asUser(db, organizer, async (c) => (await c.query(
    "insert into public.campus_events(college_id,title,starts_at,venue,organizer_id,description) values ($1,$2,now() + interval '3 hours','Main hall',$3,'Come along') returning id",
    [college_id, `${label} fest`, organizer])).rows[0], { commit: true });
  return { organizer, mate, other, id, college_id };
}

test("students create events for their own college only", async () => {
  const { organizer, other, college_id } = await eventFixture("e1");
  const wrongCollege = await asUser(db, other, (c) => fails(c,
    "insert into public.campus_events(college_id,title,starts_at,organizer_id) values ($1,'Sneaky',now(),$2)", [college_id, other]));
  assert.ok(wrongCollege, "an event for another college must be refused");
  const forged = await asUser(db, organizer, (c) => fails(c,
    "insert into public.campus_events(college_id,title,starts_at,organizer_id) values ($1,'Forged',now(),$2)", [college_id, other]));
  assert.ok(forged, "an event cannot name someone else as organizer");
});

test("events are visible at the college only, and only the organizer can edit or delete", async () => {
  const { organizer, mate, other, id } = await eventFixture("e2");
  const visible = (uid) => asUser(db, uid, async (c) => (await c.query("select id from public.campus_events where id=$1", [id])).rows.length);
  assert.equal(await visible(mate), 1);
  assert.equal(await visible(other), 0);
  assert.equal(await asUser(db, mate, async (c) => (await c.query("update public.campus_events set title='Hijacked' where id=$1 returning id", [id])).rowCount), 0);
  assert.equal(await asUser(db, mate, async (c) => (await c.query("delete from public.campus_events where id=$1 returning id", [id])).rowCount), 0);
  assert.equal(await asUser(db, organizer, async (c) => (await c.query("update public.campus_events set title='Renamed' where id=$1 returning id", [id])).rowCount), 1);
});

test("RSVPs: students at the college can RSVP and see attendees; others cannot", async () => {
  const { organizer, mate, other, id } = await eventFixture("e3");
  await asUser(db, mate, (c) => c.query("insert into public.event_rsvps(event_id,user_id,status) values ($1,$2,'going')", [id, mate]), { commit: true });
  assert.equal(await asUser(db, organizer, async (c) => (await c.query("select user_id from public.event_rsvps where event_id=$1", [id])).rows.length), 1);
  assert.ok(await asUser(db, other, (c) => fails(c, "insert into public.event_rsvps(event_id,user_id,status) values ($1,$2,'going')", [id, other])));
  assert.equal(await asUser(db, other, async (c) => (await c.query("select user_id from public.event_rsvps")).rows.length), 0);
  assert.ok(await asUser(db, mate, (c) => fails(c, "insert into public.event_rsvps(event_id,user_id,status) values ($1,$2,'going')", [id, organizer])));
});

test("event reminders go to people who are going, once, and only the server can send them", async () => {
  const { mate, id } = await eventFixture("e4");
  await asUser(db, mate, (c) => c.query("insert into public.event_rsvps(event_id,user_id,status) values ($1,$2,'going')", [id, mate]), { commit: true });
  assert.ok(await asUser(db, mate, (c) => fails(c, "select public.send_event_reminders()")), "students cannot trigger reminders");
  const first = await db.query("select public.send_event_reminders() as n");
  assert.ok(first.rows[0].n >= 1);
  const second = await db.query("select public.send_event_reminders() as n");
  assert.equal(second.rows[0].n, 0, "a reminder is sent only once");
  const notes = await db.query("select count(*)::int as n from public.notifications where recipient_id=$1 and kind='event_reminder' and event_id=$2", [mate, id]);
  assert.equal(notes.rows[0].n, 1);
});

// ---------- Marketplace and reports (migration 0020) ----------
async function listingFixture(label, extra = "") {
  const college = `Campus L-${label}`;
  const seller = await createUser(db, { name: `${label} Seller`, college, verified: true });
  const buyer = await createUser(db, { name: `${label} Buyer`, college, verified: true });
  const other = await createUser(db, { name: `${label} Other`, college: `${college}-other`, verified: true });
  const { rows: [{ college_id }] } = await db.query("select college_id from public.profiles where id=$1", [seller]);
  const { id } = await asUser(db, seller, async (c) => (await c.query(
    "insert into public.listings(seller_id,college_id,title,description,price,category,condition) values ($1,$2,'Used textbook','Good shape',250,'books','good') returning id",
    [seller, college_id])).rows[0], { commit: true });
  return { seller, buyer, other, id, college_id };
}

test("listings are visible at the seller's college only", async () => {
  const { buyer, other, id } = await listingFixture("l1");
  const visible = (uid) => asUser(db, uid, async (c) => (await c.query("select id from public.listings where id=$1", [id])).rows.length);
  assert.equal(await visible(buyer), 1);
  assert.equal(await visible(other), 0);
});

test("sellers manage only their own listings, and removed listings disappear", async () => {
  const { seller, buyer, id } = await listingFixture("l2");
  assert.equal(await asUser(db, buyer, async (c) => (await c.query("update public.listings set price=1 where id=$1 returning id", [id])).rowCount), 0);
  assert.equal(await asUser(db, buyer, async (c) => (await c.query("delete from public.listings where id=$1 returning id", [id])).rowCount), 0);
  assert.equal(await asUser(db, seller, async (c) => (await c.query("update public.listings set status='sold' where id=$1 returning id", [id])).rowCount), 1);
  assert.ok(await asUser(db, seller, (c) => fails(c, "update public.listings set status='removed' where id=$1", [id])), "sellers cannot mark a listing removed");
  await db.query("update public.listings set status='removed' where id=$1", [id]);
  assert.equal(await asUser(db, buyer, async (c) => (await c.query("select id from public.listings where id=$1", [id])).rows.length), 0);
});

test("listing details are validated by the database", async () => {
  const { seller, college_id } = await listingFixture("l3");
  const attempt = (price, category, images) => asUser(db, seller, (c) => fails(c,
    "insert into public.listings(seller_id,college_id,title,price,category,condition,image_paths) values ($1,$2,'Valid title',$3,$4,'good',$5::text[])",
    [seller, college_id, price, category, images]));
  assert.ok(await attempt(-5, "books", []), "negative price refused");
  assert.ok(await attempt(10, "weapons", []), "unknown category refused");
  assert.ok(await attempt(10, "books", ["a", "b", "c", "d", "e", "f"]), "more than five photos refused");
  assert.equal(await attempt(10, "books", ["a"]), null);
});

test("listing photos are visible to the seller's college, not strangers", async () => {
  const { seller, buyer, other } = await listingFixture("l4");
  await db.query("insert into storage.objects(bucket_id,name,owner) values ('marketplace-media',$1,$2)", [`${seller}/chair.png`, seller]);
  const count = (uid) => asUser(db, uid, async (c) => (await c.query("select name from storage.objects where bucket_id='marketplace-media'")).rows.length);
  assert.equal(await count(buyer), 1);
  assert.equal(await count(other), 0);
  await db.query("update public.profiles set is_private = true where id=$1", [seller]);
  assert.equal(await count(buyer), 1, "a private account does not hide its listing photos");
});

test("reports: students can file one per item, see only their own, and cannot edit them", async () => {
  const { seller, buyer, id } = await listingFixture("l5");
  assert.equal(await asUser(db, buyer, (c) => fails(c, "insert into public.reports(reporter_id,target_type,target_id,reason) values ($1,'listing',$2,'Looks like a scam')", [buyer, id])), null);
  await asUser(db, buyer, (c) => c.query("insert into public.reports(reporter_id,target_type,target_id,reason) values ($1,'listing',$2,'Looks like a scam')", [buyer, id]), { commit: true });
  assert.ok(await asUser(db, buyer, (c) => fails(c, "insert into public.reports(reporter_id,target_type,target_id,reason) values ($1,'listing',$2,'Again')", [buyer, id])), "duplicate report refused");
  assert.equal(await asUser(db, seller, async (c) => (await c.query("select id from public.reports")).rows.length), 0);
  assert.ok(await asUser(db, buyer, (c) => fails(c, "update public.reports set status='dismissed'")));
  assert.ok(await asUser(db, unverified, (c) => fails(c, "insert into public.reports(reporter_id,target_type,target_id,reason) values ($1,'listing',$2,'x y z')", [unverified, id])));
});

// ---------- Administration and moderation (migration 0021) ----------
test("moderation functions cannot be called by students or anonymous visitors", async () => {
  const u = await createUser(db, { name: "Mod Student", college: "Campus MD", verified: true });
  const call = "select public.admin_moderate($1, 'x@example.edu', 'suspend_user', $1, 'reason')";
  assert.match(await asUser(db, u, (c) => fails(c, call, [u])) ?? "", /permission denied/);
  assert.match(await asAnon(db, (c) => fails(c, call, [u])) ?? "", /permission denied/);
  assert.match(await asUser(db, u, (c) => fails(c, "select * from public.admin_audit_log")) ?? "", /permission denied/);
});

test("suspending a user needs a reason, works, is audited, and can be reversed", async () => {
  const target = await createUser(db, { name: "Susp Target", college: "Campus MS1", verified: true });
  await assert.rejects(db.query("select public.admin_moderate($1,'a@x.edu','suspend_user',$2,' ')", [admin, target]), /reason is required/);
  await db.query("select public.admin_moderate($1,'a@x.edu','suspend_user',$2,'Harassment')", [admin, target]);
  const state = await db.query("select suspended_at, suspended_reason from public.profiles where id=$1", [target]);
  assert.ok(state.rows[0].suspended_at); assert.equal(state.rows[0].suspended_reason, "Harassment");
  const audit = await db.query("select action, note, admin_email from public.admin_audit_log where target_id=$1", [target]);
  assert.equal(audit.rows[0].action, "suspend_user"); assert.equal(audit.rows[0].note, "Harassment");
  await db.query("select public.admin_moderate($1,'a@x.edu','unsuspend_user',$2,null)", [admin, target]);
  assert.equal((await db.query("select suspended_at from public.profiles where id=$1", [target])).rows[0].suspended_at, null);
});

test("administrators cannot suspend themselves or other administrators", async () => {
  const other = await createUser(db, { name: "Other Admin", admin: true });
  await assert.rejects(db.query("select public.admin_moderate($1,'a@x.edu','suspend_user',$1,'x y')", [admin]), /own account/);
  await assert.rejects(db.query("select public.admin_moderate($1,'a@x.edu','suspend_user',$2,'x y')", [admin, other]), /Administrator accounts/);
});

test("removing content and resolving reports are applied and audited", async () => {
  const author = await createUser(db, { name: "Rm Author", college: "Campus RM", verified: true });
  const reporter = await createUser(db, { name: "Rm Reporter", college: "Campus RM", verified: true });
  const { rows: [{ id: postId }] } = await db.query("insert into public.posts(user_id,content) values ($1,'bad post') returning id", [author]);
  const { rows: [{ id: reportId }] } = await db.query("insert into public.reports(reporter_id,target_type,target_id,reason) values ($1,'post',$2,'Abusive') returning id", [reporter, postId]);
  await db.query("select public.admin_moderate($1,'a@x.edu','remove_post',$2,'Abusive content')", [admin, postId]);
  assert.equal((await db.query("select id from public.posts where id=$1", [postId])).rows.length, 0);
  await db.query("select public.admin_moderate($1,'a@x.edu','resolve_report',$2,'Post removed')", [admin, reportId]);
  const report = await db.query("select status, resolved_by from public.reports where id=$1", [reportId]);
  assert.equal(report.rows[0].status, "actioned"); assert.equal(report.rows[0].resolved_by, admin);
  await assert.rejects(db.query("select public.admin_moderate($1,'a@x.edu','remove_post',$2,null)", [admin, postId]), /Nothing was changed/);
  await assert.rejects(db.query("select public.admin_moderate($1,'a@x.edu','do_anything',$2,null)", [admin, postId]), /Unknown action/);
});

test("listings can be removed and restored by administrators", async () => {
  const seller = await createUser(db, { name: "Lst Seller", college: "Campus LS", verified: true });
  const { rows: [{ college_id }] } = await db.query("select college_id from public.profiles where id=$1", [seller]);
  const { rows: [{ id }] } = await db.query("insert into public.listings(seller_id,college_id,title,price,category,condition) values ($1,$2,'Item name',5,'other','good') returning id", [seller, college_id]);
  await db.query("select public.admin_moderate($1,'a@x.edu','remove_listing',$2,'Scam')", [admin, id]);
  assert.equal((await db.query("select status from public.listings where id=$1", [id])).rows[0].status, "removed");
  await db.query("select public.admin_moderate($1,'a@x.edu','restore_listing',$2,null)", [admin, id]);
  assert.equal((await db.query("select status from public.listings where id=$1", [id])).rows[0].status, "active");
});

test("colleges: create, rename, and refuse deleting a college that has students", async () => {
  const { rows: [{ id }] } = await db.query("select public.admin_save_college($1,'a@x.edu',null,'  New Test College ','Pune','MH') as id", [admin]);
  await db.query("select public.admin_save_college($1,'a@x.edu',$2,'Renamed College','Pune','MH')", [admin, id]);
  assert.equal((await db.query("select name from public.colleges where id=$1", [id])).rows[0].name, "Renamed College");
  const u = await createUser(db, { name: "College Member", college: "Renamed College", verified: true });
  await assert.rejects(db.query("select public.admin_delete_college($1,'a@x.edu',$2)", [admin, id]), /still has students/);
  await db.query("update public.profiles set college_id = null where id=$1", [u]);
  await db.query("select public.admin_delete_college($1,'a@x.edu',$2)", [admin, id]);
  const log = await db.query("select action from public.admin_audit_log where target_id=$1 order by created_at", [id]);
  assert.deepEqual(log.rows.map((r) => r.action), ["create_college", "update_college", "delete_college"]);
});
