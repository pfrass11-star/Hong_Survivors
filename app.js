/* Hong Survivors — front-end demo.
   Data model mirrors social_media_schema.sql (tables: role, app_user, user_settings, post,
   post_edit_history, post_like, repost, post_view, comment, comment_like, hashtag, follow,
   block, mute, notification, search_history, report, report_review, filtered_keyword,
   keyword_match, guardian_child, restriction). Everything lives in localStorage.
   Counters (likes, followers, ...) are derived from the relationship lists, so they never drift. */
'use strict';

const KEY = 'hong_survivors_db_v1';
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const now = () => new Date().toISOString();
const ago = (iso) => {
  const s = Math.max(1, (Date.now() - new Date(iso)) / 1000);
  if (s < 60) return Math.floor(s) + 's';
  if (s < 3600) return Math.floor(s / 60) + 'm';
  if (s < 86400) return Math.floor(s / 3600) + 'h';
  if (s < 604800) return Math.floor(s / 86400) + 'd';
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
};
const ageOf = (bday) => Math.floor((Date.now() - new Date(bday)) / 31557600000);

/* ---------- seed + persistence ---------- */
function seed() {
  const h = (n) => new Date(Date.now() - n * 3600000).toISOString();
  const u = (id, username, display_name, bio, role_id, birthday, extra = {}) => ({
    user_id: id, username, email: username + '@example.com', password_hash: 'demo', bio, display_name,
    birthday, avatar_url: null, created_at: h(2000), gender: null, role_id, is_private: false, ...extra,
  });
  const db = {
    seq: { post: 20, comment: 20, user: 20, report: 5, notification: 1, keyword: 5, match: 1, edit: 1, restriction: 1, review: 1, history: 1 },
    session: { userId: 2 },
    roles: [{ role_id: 1, name: 'admin' }, { role_id: 2, name: 'guardian' }, { role_id: 3, name: 'standard' }, { role_id: 4, name: 'child' }],
    users: [
      u(1, 'hong', 'Hong (admin)', 'Keeps the lights on and the reports moving.', 1, '1988-03-14'),
      u(2, 'lena_g', 'Lena Gruber', 'Parent, baker, bad at chess.', 2, '1986-07-02'),
      u(3, 'maya.tran', 'Maya Tran', 'Trail maps and bad puns.', 3, '1995-11-21'),
      u(4, 'theo_k', 'Theo Kim', 'Making small things for the web.', 3, '1992-01-09'),
      u(5, 'june', 'June Okafor', 'Night shift. Notebook full of weather.', 3, '1990-05-30', { is_private: true }),
      u(6, 'kit_14', 'Kit', 'Skateboards, drawing, cats.', 4, '2012-09-12'),
    ],
    settings: {},
    posts: [], edits: [], likes: [], reposts: [], views: [], comments: [], commentLikes: [],
    follows: [], blocks: [], mutes: [], notifications: [], searches: [], reports: [], reviews: [],
    keywords: [{ keyword_id: 1, keyword: 'giveaway scam', created_by_admin_id: 1, is_active: true, created_at: h(500) }],
    matches: [], guardianChild: [{ guardian_id: 2, child_id: 6, created_at: h(900) }],
    restrictions: [
      { restriction_id: 1, guardian_id: 2, child_id: 6, restriction_type: 'content_filter', restriction_value: { enabled: true } },
      { restriction_id: 2, guardian_id: 2, child_id: 6, restriction_type: 'visibility', restriction_value: { posts: 'followers' } },
    ],
  };
  db.users.forEach((x) => (db.settings[x.user_id] = { theme: 'system', language: 'en', notify: true, show_status_reference: true }));
  const p = (id, user_id, content, hrs, visibility = 'public') =>
    db.posts.push({ post_id: id, user_id, content, created_at: h(hrs), updated_at: h(hrs), deleted_at: null, status: 'published', visibility });
  p(1, 3, 'Found a creek crossing that is not on any map. Keeping the location to myself, sharing the feeling. #trail #weekend', 3);
  p(2, 4, 'Shipped a tiny feature today: the settings page now remembers your last tab. Small wins. #webdev', 6);
  p(3, 5, 'Fog so thick the streetlights have halos. 4am is a different city. #nightshift', 9);
  p(4, 2, 'Sourdough update: the starter has a name now and it is Gerald. #baking', 14);
  p(5, 6, 'Landed my first kickflip!! #skate', 20, 'followers');
  p(6, 3, 'Reminder that a good map shows what to leave out. #trail #design', 30);
  p(7, 1, 'Welcome to Hong Survivors. Short posts, real replies. Be decent, report what is not. #welcome', 60);
  const c = (id, post_id, user_id, content, hrs, parent_id = null) =>
    db.comments.push({ comment_id: id, post_id, user_id, parent_id, content, created_at: h(hrs), deleted_at: null });
  c(1, 1, 4, 'Now I want to know where. No, do not tell me.', 2.5);
  c(2, 1, 3, 'Ha. Some places need protecting.', 2, 1);
  c(3, 4, 3, 'Gerald deserves a bigger jar.', 12);
  c(4, 5, 2, 'Proud of you, Kit!', 19);
  [[2, 1], [4, 1], [5, 1], [3, 2], [6, 2], [1, 3], [3, 4], [4, 7], [5, 7], [2, 7], [3, 7], [2, 5]].forEach(([user_id, post_id]) => db.likes.push({ user_id, post_id, created_at: now() }));
  db.reposts.push({ repost_id: 1, user_id: 4, post_id: 1, created_at: h(2.8) }, { repost_id: 2, user_id: 3, post_id: 2, created_at: h(5) });
  [[2, 3], [2, 4], [2, 6], [3, 4], [3, 2], [4, 3], [6, 2], [5, 3], [1, 3], [1, 4]].forEach(([follower_id, followed_id]) => db.follows.push({ follower_id, followed_id, created_at: now() }));
  return db;
}
let db;
try { db = JSON.parse(localStorage.getItem(KEY)) || seed(); } catch { db = seed(); }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { /* storage full or blocked */ } };
const nextId = (k) => ++db.seq[k];

/* ---------- lookups ---------- */
const me = () => db.users.find((x) => x.user_id === db.session.userId);
const user = (id) => db.users.find((x) => x.user_id === id);
const byName = (n) => db.users.find((x) => x.username.toLowerCase() === String(n).toLowerCase());
const role = (u) => db.roles.find((r) => r.role_id === u.role_id).name;
const settings = () => db.settings[me().user_id];
const isFollowing = (a, b) => db.follows.some((f) => f.follower_id === a && f.followed_id === b);
const blocked = (a, b) => db.blocks.some((x) => (x.blocker_id === a && x.blocked_id === b) || (x.blocker_id === b && x.blocked_id === a));
const muted = (a, b) => db.mutes.some((x) => x.muter_id === a && x.muted_id === b);
const followers = (id) => db.follows.filter((f) => f.followed_id === id).length;
const following = (id) => db.follows.filter((f) => f.follower_id === id).length;
const likeCount = (pid) => db.likes.filter((l) => l.post_id === pid).length;
const repostCount = (pid) => db.reposts.filter((r) => r.post_id === pid).length;
const commentCount = (pid) => db.comments.filter((c) => c.post_id === pid && !c.deleted_at).length;
const viewCount = (pid) => db.views.filter((v) => v.post_id === pid).length;
const unreadCount = () => db.notifications.filter((n) => n.recipient_user_id === me().user_id && !n.read_at).length;
const hashtagsIn = (text) => [...new Set((text.match(/#[A-Za-z0-9_]{1,39}/g) || []).map((t) => t.slice(1).toLowerCase()))];
const colorFor = (id) => ['#1E6F7A', '#B4432C', '#5B5BA6', '#2E7D4F', '#9A6B14', '#8A3D6E'][id % 6];
const childFilterOn = (u) => role(u) === 'child' && db.restrictions.some((r) => r.child_id === u.user_id && r.restriction_type === 'content_filter' && r.restriction_value?.enabled);

function hasKeywordMatch(text) {
  const t = text.toLowerCase();
  return db.keywords.filter((k) => k.is_active && t.includes(k.keyword.toLowerCase()));
}
function canSee(post, viewer = me()) {
  if (post.deleted_at) return false;
  if (post.status === 'draft') return post.user_id === viewer.user_id;
  if (post.user_id === viewer.user_id) return true;
  if (blocked(viewer.user_id, post.user_id)) return false;
  if (role(viewer) !== 'admin') {
    if (post.visibility === 'private') return false;
    const author = user(post.user_id);
    const fol = isFollowing(viewer.user_id, post.user_id);
    if (post.visibility === 'followers' && !fol) return false;
    if (author.is_private && !fol) return false;
  }
  if (childFilterOn(viewer) && db.matches.some((m) => m.post_id === post.post_id)) return false;
  return true;
}
function notify(recipient, actor, type, post_id = null, comment_id = null) {
  if (recipient === actor || !db.settings[recipient]?.notify) return;
  db.notifications.push({ notification_id: nextId('notification'), recipient_user_id: recipient, actor_user_id: actor, post_id, comment_id, notification_type: type, created_at: now(), read_at: null });
}
function scanKeywords(text, ref) {
  hasKeywordMatch(text).forEach((k) => db.matches.push({ match_id: nextId('match'), keyword_id: k.keyword_id, ...ref, matched_text: k.keyword, detected_at: now(), review_status: 'pending' }));
}

/* ---------- ui helpers ---------- */
let toastTimer;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2400); }
const avatar = (u, cls = '') => `<span class="avatar ${cls}" style="background:${colorFor(u.user_id)}" aria-hidden="true">${esc(u.display_name[0].toUpperCase())}</span>`;
function richText(text) {
  return esc(text)
    .replace(/#([A-Za-z0-9_]{1,39})/g, '<a class="tag" href="#/search?q=%23$1">#$1</a>')
    .replace(/@([A-Za-z0-9_.]+)/g, (m, n) => (byName(n) ? `<a class="tag" href="#/u/${n}">@${n}</a>` : m));
}
function ring(len, max) {
  const r = 11, c = 2 * Math.PI * r, off = c * (1 - Math.min(len, max) / max);
  return `<svg class="ring ${max - len <= 20 ? 'warn' : ''}" viewBox="0 0 28 28" aria-hidden="true"><circle class="track" cx="14" cy="14" r="${r}"/><circle class="fill" cx="14" cy="14" r="${r}" stroke-dasharray="${c}" stroke-dashoffset="${off}"/></svg>`;
}
function openDialog(html) { const d = $('#dialog'); d.innerHTML = html; if (!d.open) d.showModal(); return d; }
const closeDialog = () => $('#dialog').close();
function confirmDialog(title, body, okLabel, onOk, danger = true) {
  const d = openDialog(`<h2>${esc(title)}</h2><p>${esc(body)}</p><menu><button class="btn" value="x" data-close>Cancel</button><button class="btn ${danger ? 'danger' : 'primary'}" data-ok>${esc(okLabel)}</button></menu>`);
  $('[data-ok]', d).onclick = () => { closeDialog(); onOk(); };
}

/* ---------- views ---------- */
function postCard(p, opts = {}) {
  const a = user(p.user_id), v = me();
  const liked = db.likes.some((l) => l.post_id === p.post_id && l.user_id === v.user_id);
  const rp = db.reposts.some((r) => r.post_id === p.post_id && r.user_id === v.user_id);
  const edited = p.updated_at !== p.created_at;
  const note = opts.repostedBy ? `<p class="repost-note">${esc(opts.repostedBy.display_name)} reposted</p>` : '';
  return `${note}<article class="post" data-post="${p.post_id}">
    <a href="#/u/${esc(a.username)}" aria-label="${esc(a.display_name)}'s profile">${avatar(a)}</a>
    <div class="post-main">
      <div class="post-head">
        <a href="#/u/${esc(a.username)}"><strong>${esc(a.display_name)}</strong></a>
        <span class="handle">@${esc(a.username)}</span>
        <a class="muted" href="#/post/${p.post_id}"><time datetime="${p.created_at}">${ago(p.created_at)}</time></a>
        ${edited ? '<span class="pill">edited</span>' : ''}${p.status === 'draft' ? '<span class="pill draft">draft</span>' : ''}${p.visibility !== 'public' ? `<span class="pill">${p.visibility}</span>` : ''}
        <button class="act more" data-act="menu" aria-label="More actions for this post">More</button>
      </div>
      <div class="post-body">${richText(p.content)}</div>
      <div class="actions">
        <a class="act" href="#/post/${p.post_id}" aria-label="${commentCount(p.post_id)} comments">Comment ${commentCount(p.post_id)}</a>
        <button class="act rp" data-act="repost" aria-pressed="${rp}">Repost ${repostCount(p.post_id)}</button>
        <button class="act like" data-act="like" aria-pressed="${liked}">${liked ? 'Liked' : 'Like'} ${likeCount(p.post_id)}</button>
        <span class="act" aria-label="${viewCount(p.post_id)} views">Views ${viewCount(p.post_id)}</span>
      </div>
    </div>
  </article>`;
}
function composeBox() {
  const v = me();
  const forced = role(v) === 'child' && db.restrictions.some((r) => r.child_id === v.user_id && r.restriction_type === 'visibility');
  return `<form class="compose" id="compose">
    ${avatar(v)}
    <div style="flex:1;min-width:0">
      <label class="sr" for="c-text" style="position:absolute;left:-999px">What is happening?</label>
      <textarea id="c-text" maxlength="280" placeholder="What is happening?" required></textarea>
      <div class="compose-foot">
        <select id="c-vis" aria-label="Who can see this post" ${forced ? 'disabled' : ''}>
          <option value="public">Everyone</option><option value="followers" ${forced ? 'selected' : ''}>Followers</option><option value="private">Only me</option>
        </select>
        <span class="spacer"></span>
        <span id="c-ring">${ring(0, 280)}</span><span class="count-left" id="c-left">280</span>
        <button type="button" class="btn" id="c-draft">Save draft</button>
        <button class="btn primary" id="c-post" disabled>Post</button>
      </div>
    </div>
  </form>`;
}
function feedItems(tab) {
  const v = me();
  const items = [];
  db.posts.filter((p) => p.status === 'published' || p.user_id === v.user_id).forEach((p) => {
    if (!canSee(p)) return;
    if (p.user_id !== v.user_id && muted(v.user_id, p.user_id)) return;
    if (tab === 'following' && p.user_id !== v.user_id && !isFollowing(v.user_id, p.user_id)) return;
    items.push({ p, at: p.created_at });
  });
  if (tab === 'following') {
    db.reposts.forEach((r) => {
      const p = db.posts.find((x) => x.post_id === r.post_id);
      if (!p || !isFollowing(v.user_id, r.user_id) || !canSee(p) || muted(v.user_id, p.user_id)) return;
      if (items.some((i) => i.p.post_id === p.post_id && !i.by)) return;
      items.push({ p, at: r.created_at, by: user(r.user_id) });
    });
  }
  return items.sort((a, b) => new Date(b.at) - new Date(a.at));
}
let homeTab = 'following';
function viewHome() {
  const items = feedItems(homeTab);
  const list = items.length
    ? items.map((i) => postCard(i.p, { repostedBy: i.by })).join('')
    : `<div class="empty"><h2>${homeTab === 'following' ? 'Nothing here yet' : 'Quiet out there'}</h2><p>${homeTab === 'following' ? 'Follow a few people and their posts will land here.' : 'Be the first to post something today.'}</p><a class="btn primary" href="#/search">Find people</a></div>`;
  return `<div class="topbar"><h1>Home</h1></div>
    <div class="tabs" role="tablist"><button role="tab" data-tab="following" aria-selected="${homeTab === 'following'}">Following</button><button role="tab" data-tab="everyone" aria-selected="${homeTab === 'everyone'}">Everyone</button></div>
    ${composeBox()}${list}`;
}
function commentHtml(c, depth = 0) {
  const a = user(c.user_id), v = me();
  const liked = db.commentLikes.some((l) => l.comment_id === c.comment_id && l.user_id === v.user_id);
  const n = db.commentLikes.filter((l) => l.comment_id === c.comment_id).length;
  const kids = db.comments.filter((x) => x.parent_id === c.comment_id && !x.deleted_at && !blocked(v.user_id, x.user_id));
  const own = c.user_id === v.user_id || role(v) === 'admin';
  return `<div class="${depth ? 'reply' : 'comment'}" data-comment="${c.comment_id}">
    <div class="post-head"><a href="#/u/${esc(a.username)}"><strong>${esc(a.display_name)}</strong></a><span class="handle">@${esc(a.username)}</span><time class="muted" datetime="${c.created_at}">${ago(c.created_at)}</time></div>
    <div class="post-body" style="font-size:16px">${richText(c.content)}</div>
    <div class="actions">
      <button class="act like" data-act="clike" aria-pressed="${liked}">${liked ? 'Liked' : 'Like'} ${n}</button>
      ${depth === 0 ? '<button class="act" data-act="reply">Reply</button>' : ''}
      ${own ? '<button class="act" data-act="cdel">Delete</button>' : '<button class="act" data-act="creport">Report</button>'}
    </div>
    ${kids.map((k) => commentHtml(k, 1)).join('')}
  </div>`;
}
function viewPost(id) {
  const p = db.posts.find((x) => x.post_id === +id);
  if (!p || !canSee(p)) return `<div class="topbar"><a href="#/home">Back</a><h1>Post</h1></div><div class="empty"><h2>This post is not available</h2><p>It may have been deleted, or the author limits who can see it.</p><a class="btn primary" href="#/home">Go home</a></div>`;
  if (p.user_id !== me().user_id && p.status === 'published' && !db.views.some((x) => x.post_id === p.post_id && x.user_id === me().user_id)) {
    db.views.push({ view_id: db.views.length + 1, user_id: me().user_id, post_id: p.post_id, viewed_at: now() }); save();
  }
  const top = db.comments.filter((c) => c.post_id === p.post_id && !c.parent_id && !c.deleted_at && !blocked(me().user_id, c.user_id));
  return `<div class="topbar"><a href="#/home" aria-label="Back to home">Back</a><h1>Post</h1></div>
    ${postCard(p)}
    <form class="comment-form" id="comment-form" data-post="${p.post_id}"><label style="position:absolute;left:-999px" for="cm">Add a comment</label><input id="cm" maxlength="200" placeholder="Add a comment" required><button class="btn primary sm">Reply</button></form>
    ${top.length ? top.map((c) => commentHtml(c)).join('') : '<div class="empty"><p>No comments yet. Say something kind.</p></div>'}`;
}
function viewProfile(name) {
  const u = byName(name), v = me();
  if (!u || blocked(v.user_id, u.user_id)) return `<div class="topbar"><h1>Profile</h1></div><div class="empty"><h2>No one by that name</h2><p>The account does not exist, or you cannot view it.</p></div>`;
  const self = u.user_id === v.user_id, fol = isFollowing(v.user_id, u.user_id);
  const posts = db.posts.filter((p) => p.user_id === u.user_id && canSee(p)).sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  const locked = u.is_private && !fol && !self && role(v) !== 'admin';
  return `<div class="topbar"><h1>${esc(u.display_name)}</h1></div>
    <section class="profile-head">
      <div class="profile-top">${avatar(u, 'lg')}<div><h1>${esc(u.display_name)}</h1><div class="muted">@${esc(u.username)} · ${role(u)}${u.is_private ? ' · private' : ''}</div></div>
        <span class="spacer"></span>
        ${self ? '<a class="btn" href="#/settings">Edit profile</a>' : `<button class="btn ${fol ? '' : 'primary'}" data-act="follow" data-user="${u.user_id}">${fol ? 'Following' : 'Follow'}</button>`}
      </div>
      <p>${esc(u.bio || '')}</p>
      <div class="stats"><span><b>${following(u.user_id)}</b> following</span><span><b>${followers(u.user_id)}</b> followers</span></div>
    </section>
    ${locked ? '<div class="empty"><h2>This account is private</h2><p>Follow @' + esc(u.username) + ' to see their posts.</p></div>' : posts.length ? posts.map((p) => postCard(p)).join('') : '<div class="empty"><h2>No posts yet</h2></div>'}`;
}
function viewSearch(q = '') {
  const v = me();
  let results = '';
  if (q.trim()) {
    const t = q.trim().replace(/^#/, '').toLowerCase();
    const isTag = q.trim().startsWith('#');
    const people = isTag ? [] : db.users.filter((u) => !blocked(v.user_id, u.user_id) && (u.username.toLowerCase().includes(t) || u.display_name.toLowerCase().includes(t)));
    const posts = db.posts.filter((p) => canSee(p) && p.status === 'published' && (isTag ? hashtagsIn(p.content).includes(t) : p.content.toLowerCase().includes(t)));
    results = `${people.length ? `<div class="card" style="margin:16px 20px"><h2>People</h2>${people.map(personRow).join('')}</div>` : ''}${posts.length ? posts.map((p) => postCard(p)).join('') : '<div class="empty"><h2>No posts found</h2><p>Try a different word or a #hashtag.</p></div>'}`;
  } else {
    const hist = db.searches.filter((s) => s.user_id === v.user_id).slice(-6).reverse();
    results = `<div class="empty"><h2>Search people, words and #tags</h2><p>Type above and press Enter.</p>${hist.length ? `<p class="muted">Recent: ${hist.map((h) => `<a href="#/search?q=${encodeURIComponent(h.search_content)}">${esc(h.search_content)}</a>`).join(', ')}</p>` : ''}</div>`;
  }
  return `<div class="topbar"><form id="search-form" style="flex:1"><label for="q" style="position:absolute;left:-999px">Search</label><input class="searchbox" id="q" style="margin:0" value="${esc(q)}" placeholder="Search" autocomplete="off"></form></div>${results}`;
}
const personRow = (u) => `<div class="list-row">${avatar(u, 'sm')}<div class="grow"><a href="#/u/${esc(u.username)}"><strong>${esc(u.display_name)}</strong></a><div class="muted">@${esc(u.username)}</div></div>${u.user_id === me().user_id ? '' : `<button class="btn sm ${isFollowing(me().user_id, u.user_id) ? '' : 'primary'}" data-act="follow" data-user="${u.user_id}">${isFollowing(me().user_id, u.user_id) ? 'Following' : 'Follow'}</button>`}</div>`;
function viewNotifications() {
  const mine = db.notifications.filter((n) => n.recipient_user_id === me().user_id).sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  const verb = { like: 'liked your post', comment: 'commented on your post', follow: 'followed you', repost: 'reposted your post', mention: 'mentioned you' };
  const html = mine.length ? mine.map((n) => {
    const a = n.actor_user_id ? user(n.actor_user_id) : null;
    const href = n.post_id ? `#/post/${n.post_id}` : a ? `#/u/${a.username}` : '#/home';
    return `<a class="notif ${n.read_at ? '' : 'unread'}" href="${href}" style="color:inherit;text-decoration:none">${a ? avatar(a, 'sm') : ''}<span><strong>${esc(a ? a.display_name : 'Someone')}</strong> ${verb[n.notification_type]} <span class="muted">${ago(n.created_at)}</span></span></a>`;
  }).join('') : '<div class="empty"><h2>No notifications</h2><p>Likes, replies and new followers show up here.</p></div>';
  mine.forEach((n) => { if (!n.read_at) n.read_at = now(); });
  save();
  return `<div class="topbar"><h1>Notifications</h1></div>${html}`;
}
function viewSettings() {
  const v = me(), s = settings();
  return `<div class="topbar"><h1>Settings</h1></div>
  <form class="form" id="settings-form">
    <label>Display name<input type="text" id="s-name" maxlength="30" value="${esc(v.display_name)}" required></label>
    <label>Bio<textarea id="s-bio" maxlength="500" rows="3">${esc(v.bio || '')}</textarea></label>
    <label class="check"><input type="checkbox" id="s-private" ${v.is_private ? 'checked' : ''}> Private account (only followers see my posts)</label>
    <label>Theme<select id="s-theme">${['system', 'light', 'dark'].map((t) => `<option ${s.theme === t ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
    <label>Language<select id="s-lang">${['en', 'es', 'fr', 'de'].map((t) => `<option ${s.language === t ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
    <label class="check"><input type="checkbox" id="s-notify" ${s.notify ? 'checked' : ''}> Send me notifications</label>
    <label class="check"><input type="checkbox" id="s-status" ${s.show_status_reference ? 'checked' : ''}> Show status on my profile</label>
    <button class="btn primary" style="justify-self:start">Save changes</button>
  </form>
  <div class="form"><h2 style="font:800 18px var(--display);margin:0">Blocked and muted</h2>${blockLists()}</div>
  <div class="form"><h2 style="font:800 18px var(--display);margin:0">Demo data</h2><p class="muted" style="margin:0">Everything is stored in this browser. Resetting restores the sample accounts and posts.</p><button class="btn danger" id="reset" style="justify-self:start">Reset demo data</button></div>`;
}
function blockLists() {
  const v = me();
  const rows = [...db.blocks.filter((b) => b.blocker_id === v.user_id).map((b) => ['Unblock', 'unblock', b.blocked_id]), ...db.mutes.filter((m) => m.muter_id === v.user_id).map((m) => ['Unmute', 'unmute', m.muted_id])];
  return rows.length ? rows.map(([label, act, id]) => `<div class="list-row">${avatar(user(id), 'sm')}<div class="grow">@${esc(user(id).username)} <span class="muted">${act === 'unblock' ? 'blocked' : 'muted'}</span></div><button class="btn sm" data-act="${act}" data-user="${id}">${label}</button></div>`).join('') : '<p class="muted" style="margin:0">No one blocked or muted.</p>';
}
function viewGuardian() {
  const v = me();
  if (role(v) !== 'guardian') return `<div class="topbar"><h1>Guardian</h1></div><div class="empty"><h2>For guardian accounts</h2><p>Guardians link to a child account and set limits on what it can see and share.</p></div>`;
  const kids = db.guardianChild.filter((g) => g.guardian_id === v.user_id).map((g) => user(g.child_id));
  return `<div class="topbar"><h1>Guardian controls</h1></div>${kids.length ? kids.map((k) => {
    const rs = db.restrictions.filter((r) => r.child_id === k.user_id && r.guardian_id === v.user_id);
    const has = (t) => rs.find((r) => r.restriction_type === t);
    return `<section class="card" style="margin:20px" data-child="${k.user_id}"><div class="list-row">${avatar(k, 'sm')}<div class="grow"><strong>${esc(k.display_name)}</strong><div class="muted">@${esc(k.username)} · age ${ageOf(k.birthday)}</div></div></div>
      <label class="check" style="padding:8px 0"><input type="checkbox" data-restrict="content_filter" ${has('content_filter')?.restriction_value?.enabled ? 'checked' : ''}> Hide posts that match filtered keywords</label>
      <label class="check" style="padding:8px 0"><input type="checkbox" data-restrict="visibility" ${has('visibility') ? 'checked' : ''}> Limit their posts to followers only</label>
      <label class="check" style="padding:8px 0">Daily screen time (minutes) <input type="number" min="0" max="1440" data-restrict="screen_time" style="width:90px;border:1px solid var(--line);background:var(--bg);border-radius:8px;padding:4px 8px" value="${has('screen_time')?.restriction_value?.minutes ?? ''}" placeholder="No limit"></label>
    </section>`;
  }).join('') : '<div class="empty"><h2>No linked children</h2><p>Link a child account to set controls.</p></div>'}`;
}
function viewAdmin() {
  const v = me();
  if (role(v) !== 'admin') return `<div class="topbar"><h1>Moderation</h1></div><div class="empty"><h2>Admins only</h2><p>Switch to the admin account from the menu to review reports.</p></div>`;
  const open = db.reports.filter((r) => ['pending', 'reviewing'].includes(r.status));
  const target = (r) => r.reported_post_id ? `Post #${r.reported_post_id}: ${esc((db.posts.find((p) => p.post_id === r.reported_post_id)?.content || '').slice(0, 80))}` : r.reported_comment_id ? `Comment #${r.reported_comment_id}: ${esc((db.comments.find((c) => c.comment_id === r.reported_comment_id)?.content || '').slice(0, 80))}` : `User @${esc(user(r.reported_user_id)?.username)}`;
  const pend = db.matches.filter((m) => m.review_status === 'pending');
  return `<div class="topbar"><h1>Moderation</h1></div>
  <section class="card" style="margin:20px"><h2>Open reports (${open.length})</h2>${open.length ? `<table class="table"><tr><th>Target</th><th>Reason</th><th></th></tr>${open.map((r) => `<tr><td>${target(r)}</td><td>${esc(r.reason)}<div class="muted">by @${esc(user(r.reporter_id).username)}</div></td><td><button class="btn sm danger" data-act="rev-act" data-id="${r.report_id}">Remove</button> <button class="btn sm" data-act="rev-dismiss" data-id="${r.report_id}">Dismiss</button></td></tr>`).join('')}</table>` : '<p class="muted">Nothing waiting. Reports land here.</p>'}</section>
  <section class="card" style="margin:20px"><h2>Keyword matches (${pend.length})</h2>${pend.length ? `<table class="table">${pend.map((m) => `<tr><td>“${esc(m.matched_text)}” in ${m.post_id ? 'post #' + m.post_id : 'comment #' + m.comment_id}</td><td><button class="btn sm danger" data-act="m-act" data-id="${m.match_id}">Remove</button> <button class="btn sm" data-act="m-dismiss" data-id="${m.match_id}">Dismiss</button></td></tr>`).join('')}</table>` : '<p class="muted">No pending matches.</p>'}</section>
  <section class="card" style="margin:20px"><h2>Filtered keywords</h2>${db.keywords.map((k) => `<div class="list-row"><div class="grow">${esc(k.keyword)} <span class="muted">${k.is_active ? 'active' : 'off'}</span></div><button class="btn sm" data-act="kw-toggle" data-id="${k.keyword_id}">${k.is_active ? 'Turn off' : 'Turn on'}</button></div>`).join('')}
    <form id="kw-form" class="list-row"><input class="searchbox" style="margin:0" id="kw" maxlength="100" placeholder="Add a keyword or phrase" required><button class="btn primary sm">Add</button></form></section>`;
}

/* ---------- side panels ---------- */
function renderRail() {
  const v = me(), r = location.hash || '#/home', unread = unreadCount();
  const link = (href, label, extra = '') => `<a href="${href}" ${r.startsWith(href) ? 'aria-current="page"' : ''}><span class="label">${label}</span>${extra}</a>`;
  $('#rail').innerHTML = `<div class="brand" aria-label="Hong Survivors">Hong<span>Survivors</span></div>
    <nav class="nav" aria-label="Primary">${link('#/home', 'Home')}${link('#/search', 'Search')}${link('#/notifications', 'Notifications', unread ? `<span class="badge" aria-label="${unread} unread">${unread}</span>` : '')}${link('#/u/' + v.username, 'Profile')}${role(v) === 'guardian' ? link('#/guardian', 'Guardian') : ''}${role(v) === 'admin' ? link('#/admin', 'Moderation', db.reports.some((x) => x.status === 'pending') ? '<span class="badge">•</span>' : '') : ''}${link('#/settings', 'Settings')}</nav>
    <div class="whoami">${avatar(v, 'sm')}<div class="who"><strong>${esc(v.display_name)}</strong><small>${role(v)}</small></div><button class="linkbtn" data-act="switch" style="margin-left:auto" aria-label="Switch account">Switch</button></div>`;
}
function renderSide() {
  const v = me();
  const tags = {};
  db.posts.filter((p) => canSee(p) && p.status === 'published').forEach((p) => hashtagsIn(p.content).forEach((t) => (tags[t] = (tags[t] || 0) + 1)));
  const top = Object.entries(tags).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const sug = db.users.filter((u) => u.user_id !== v.user_id && !isFollowing(v.user_id, u.user_id) && !blocked(v.user_id, u.user_id) && role(u) !== 'admin').slice(0, 3);
  $('#side').innerHTML = `<form id="side-search"><label for="sq" style="position:absolute;left:-999px">Search</label><input class="searchbox" id="sq" placeholder="Search" autocomplete="off"></form>
    <section class="card"><h2>Trending</h2>${top.length ? top.map(([t, n]) => `<div class="list-row"><a class="grow tag" href="#/search?q=%23${t}">#${esc(t)}</a><span class="muted">${n} post${n > 1 ? 's' : ''}</span></div>`).join('') : '<p class="muted" style="margin:0">Hashtags will trend here.</p>'}</section>
    <section class="card"><h2>Who to follow</h2>${sug.length ? sug.map(personRow).join('') : '<p class="muted" style="margin:0">You follow everyone here.</p>'}</section>`;
}

/* ---------- router ---------- */
function route() {
  const hash = location.hash || '#/home';
  const [path, qs] = hash.slice(2).split('?');
  const [page, arg] = path.split('/');
  const q = new URLSearchParams(qs || '').get('q') || '';
  const views = { home: viewHome, post: () => viewPost(arg), u: () => viewProfile(decodeURIComponent(arg || '')), search: () => viewSearch(q), notifications: viewNotifications, settings: viewSettings, guardian: viewGuardian, admin: viewAdmin };
  const f = views[page] || viewHome;
  const th = settings().theme;
  document.documentElement.dataset.theme = th === 'system' ? '' : th;
  $('#main').innerHTML = f();
  renderRail(); renderSide();
  document.title = 'Hong Survivors';
}
function rerender() { const y = scrollY; route(); scrollTo(0, y); }
window.addEventListener('hashchange', () => { route(); scrollTo(0, 0); });

/* ---------- events ---------- */
function postById(el) { const a = el.closest('[data-post]'); return a ? db.posts.find((p) => p.post_id === +a.dataset.post) : null; }
function publish(text, status) {
  const v = me();
  const forced = db.restrictions.find((r) => r.child_id === v.user_id && r.restriction_type === 'visibility');
  const vis = forced ? 'followers' : $('#c-vis').value;
  const p = { post_id: nextId('post'), user_id: v.user_id, content: text, created_at: now(), updated_at: now(), deleted_at: null, status, visibility: vis };
  db.posts.push(p);
  if (status === 'published') {
    scanKeywords(text, { post_id: p.post_id });
    (text.match(/@([A-Za-z0-9_.]+)/g) || []).forEach((m) => { const t = byName(m.slice(1)); if (t) notify(t.user_id, v.user_id, 'mention', p.post_id); });
  }
  save(); rerender(); toast(status === 'draft' ? 'Draft saved' : 'Posted');
}
function postMenu(p) {
  const v = me(), own = p.user_id === v.user_id, admin = role(v) === 'admin';
  const hist = db.edits.filter((e) => e.post_id === p.post_id);
  const item = (act, label, cls = '') => `<button data-do="${act}" class="${cls}">${label}</button>`;
  const d = openDialog(`<h2>Post options</h2><div class="menu-list">
    ${own ? item('edit', 'Edit post') + (p.status === 'draft' ? item('publish', 'Publish draft') : '') + item('delete', 'Delete post', 'danger') : item('report', 'Report post', 'danger') + item('mute', `Mute @${esc(user(p.user_id).username)}`) + item('block', `Block @${esc(user(p.user_id).username)}`, 'danger')}
    ${hist.length ? item('history', `View edit history (${hist.length})`) : ''}${admin && !own ? item('delete', 'Remove as admin', 'danger') : ''}</div><menu><button class="btn" data-close>Close</button></menu>`);
  d.querySelectorAll('[data-do]').forEach((b) => (b.onclick = () => postAction(b.dataset.do, p)));
}
function reportDialog(target) {
  const d = openDialog(`<h2>Report</h2><form id="rep"><div class="form" style="padding:0"><label>Reason<select id="r-reason"><option>Spam</option><option>Harassment</option><option>Hate or abuse</option><option>Unsafe for kids</option><option>Other</option></select></label><label>Details (optional)<textarea id="r-det" rows="3"></textarea></label></div><menu><button type="button" class="btn" data-close>Cancel</button><button class="btn primary">Send report</button></menu></form>`);
  $('#rep', d).onsubmit = (e) => {
    e.preventDefault();
    db.reports.push({ report_id: nextId('report'), reporter_id: me().user_id, reported_post_id: null, reported_comment_id: null, reported_user_id: null, ...target, reason: $('#r-reason').value, details: $('#r-det').value || null, created_at: now(), status: 'pending' });
    save(); closeDialog(); toast('Report sent'); renderRail();
  };
}
function postAction(act, p) {
  const v = me();
  if (act === 'edit') {
    const d = openDialog(`<h2>Edit post</h2><form id="ed"><textarea id="ed-t" maxlength="280" rows="4" style="width:100%;border:1px solid var(--line);background:var(--bg);border-radius:10px;padding:10px">${esc(p.content)}</textarea><menu><button type="button" class="btn" data-close>Cancel</button><button class="btn primary">Save changes</button></menu></form>`);
    $('#ed', d).onsubmit = (e) => {
      e.preventDefault(); const t = $('#ed-t').value.trim(); if (!t) return;
      if (t !== p.content) { db.edits.push({ edit_id: nextId('edit'), post_id: p.post_id, edited_by_user_id: v.user_id, previous_content: p.content, edited_at: now() }); p.content = t; p.updated_at = now(); scanKeywords(t, { post_id: p.post_id }); }
      save(); closeDialog(); rerender(); toast('Changes saved');
    };
  } else if (act === 'publish') { p.status = 'published'; p.created_at = p.updated_at = now(); save(); closeDialog(); rerender(); toast('Published'); }
  else if (act === 'delete') { closeDialog(); confirmDialog('Delete this post?', 'It will disappear for everyone. This cannot be undone.', 'Delete post', () => { p.deleted_at = now(); save(); rerender(); toast('Deleted'); if (location.hash.startsWith('#/post/')) location.hash = '#/home'; }); }
  else if (act === 'history') {
    const h = db.edits.filter((e) => e.post_id === p.post_id).reverse();
    openDialog(`<h2>Edit history</h2>${h.map((e) => `<div class="list-row" style="display:block"><div class="muted">${new Date(e.edited_at).toLocaleString()}</div>${esc(e.previous_content)}</div>`).join('')}<menu><button class="btn" data-close>Close</button></menu>`);
  } else if (act === 'report') { closeDialog(); reportDialog({ reported_post_id: p.post_id }); }
  else if (act === 'mute') { db.mutes.push({ muter_id: v.user_id, muted_id: p.user_id, created_at: now() }); save(); closeDialog(); rerender(); toast('Muted'); }
  else if (act === 'block') { closeDialog(); doBlock(p.user_id); }
}
function doBlock(id) {
  confirmDialog(`Block @${user(id).username}?`, 'You will not see each other’s posts or comments, and any follows between you end.', 'Block', () => {
    db.blocks.push({ blocker_id: me().user_id, blocked_id: id, created_at: now() });
    db.follows = db.follows.filter((f) => !((f.follower_id === me().user_id && f.followed_id === id) || (f.follower_id === id && f.followed_id === me().user_id)));
    save(); rerender(); toast('Blocked');
  });
}
function switchDialog() {
  const d = openDialog(`<h2>Switch account</h2><p class="muted" style="margin-top:-6px">Demo accounts, one per role.</p><div class="menu-list">${db.users.map((u) => `<button data-user="${u.user_id}">${esc(u.display_name)} <span class="muted">@${esc(u.username)} · ${role(u)}</span></button>`).join('')}</div><menu><button class="btn" data-close>Close</button></menu>`);
  d.querySelectorAll('[data-user]').forEach((b) => (b.onclick = () => { db.session.userId = +b.dataset.user; save(); closeDialog(); location.hash = '#/home'; route(); }));
}

document.addEventListener('click', (e) => {
  if (e.target.closest('[data-close]')) { e.preventDefault(); closeDialog(); return; }
  const tab = e.target.closest('[data-tab]');
  if (tab) { homeTab = tab.dataset.tab; rerender(); return; }
  const t = e.target.closest('[data-act]');
  if (!t) return;
  const act = t.dataset.act, v = me();
  const p = postById(t);
  if (act === 'switch') return switchDialog();
  if (act === 'like' && p) {
    const i = db.likes.findIndex((l) => l.post_id === p.post_id && l.user_id === v.user_id);
    if (i >= 0) db.likes.splice(i, 1); else { db.likes.push({ user_id: v.user_id, post_id: p.post_id, created_at: now() }); notify(p.user_id, v.user_id, 'like', p.post_id); }
    save(); return rerender();
  }
  if (act === 'repost' && p) {
    const i = db.reposts.findIndex((r) => r.post_id === p.post_id && r.user_id === v.user_id);
    if (i >= 0) db.reposts.splice(i, 1); else { db.reposts.push({ repost_id: Date.now(), user_id: v.user_id, post_id: p.post_id, created_at: now() }); notify(p.user_id, v.user_id, 'repost', p.post_id); }
    save(); return rerender();
  }
  if (act === 'menu' && p) return postMenu(p);
  if (act === 'follow') {
    const id = +t.dataset.user, i = db.follows.findIndex((f) => f.follower_id === v.user_id && f.followed_id === id);
    if (i >= 0) db.follows.splice(i, 1); else { db.follows.push({ follower_id: v.user_id, followed_id: id, created_at: now() }); notify(id, v.user_id, 'follow'); }
    save(); return rerender();
  }
  if (act === 'unblock') { db.blocks = db.blocks.filter((b) => !(b.blocker_id === v.user_id && b.blocked_id === +t.dataset.user)); save(); return rerender(); }
  if (act === 'unmute') { db.mutes = db.mutes.filter((m) => !(m.muter_id === v.user_id && m.muted_id === +t.dataset.user)); save(); return rerender(); }
  const cEl = t.closest('[data-comment]'), c = cEl && db.comments.find((x) => x.comment_id === +cEl.dataset.comment);
  if (act === 'clike' && c) {
    const i = db.commentLikes.findIndex((l) => l.comment_id === c.comment_id && l.user_id === v.user_id);
    if (i >= 0) db.commentLikes.splice(i, 1); else db.commentLikes.push({ user_id: v.user_id, comment_id: c.comment_id, created_at: now() });
    save(); return rerender();
  }
  if (act === 'cdel' && c) return confirmDialog('Delete this comment?', 'Replies stay visible only if you keep the thread open.', 'Delete comment', () => { c.deleted_at = now(); save(); rerender(); toast('Deleted'); });
  if (act === 'creport' && c) return reportDialog({ reported_comment_id: c.comment_id });
  if (act === 'reply' && c) {
    if (cEl.querySelector('.inline-reply')) return;
    cEl.querySelector('.actions').insertAdjacentHTML('afterend', `<form class="comment-form inline-reply" style="padding:8px 0" data-parent="${c.comment_id}"><input maxlength="200" placeholder="Reply to @${esc(user(c.user_id).username)}" required aria-label="Reply"><button class="btn primary sm">Reply</button></form>`);
    return cEl.querySelector('.inline-reply input').focus();
  }
  const id = +t.dataset.id;
  if (act === 'rev-act' || act === 'rev-dismiss') {
    const r = db.reports.find((x) => x.report_id === id);
    if (act === 'rev-act') {
      const now_ = now();
      if (r.reported_post_id) db.posts.find((x) => x.post_id === r.reported_post_id).deleted_at = now_;
      if (r.reported_comment_id) db.comments.find((x) => x.comment_id === r.reported_comment_id).deleted_at = now_;
    }
    r.status = act === 'rev-act' ? 'acted' : 'dismissed';
    db.reviews.push({ review_id: nextId('review'), report_id: id, admin_user_id: v.user_id, action: act === 'rev-act' ? 'remove_content' : 'dismiss', notes: null, reviewed_at: now() });
    save(); return rerender();
  }
  if (act === 'm-act' || act === 'm-dismiss') {
    const m = db.matches.find((x) => x.match_id === id);
    if (act === 'm-act') { if (m.post_id) db.posts.find((x) => x.post_id === m.post_id).deleted_at = now(); if (m.comment_id) db.comments.find((x) => x.comment_id === m.comment_id).deleted_at = now(); }
    m.review_status = act === 'm-act' ? 'actioned' : 'dismissed'; save(); return rerender();
  }
  if (act === 'kw-toggle') { const k = db.keywords.find((x) => x.keyword_id === id); k.is_active = !k.is_active; save(); return rerender(); }
});

document.addEventListener('input', (e) => {
  if (e.target.id === 'c-text') {
    const len = e.target.value.length;
    $('#c-ring').innerHTML = ring(len, 280);
    const left = $('#c-left'); left.textContent = 280 - len; left.classList.toggle('warn', 280 - len <= 20);
    $('#c-post').disabled = !e.target.value.trim();
  }
});
document.addEventListener('change', (e) => {
  const r = e.target.dataset.restrict;
  if (!r) return;
  const kid = +e.target.closest('[data-child]').dataset.child, g = me().user_id;
  db.restrictions = db.restrictions.filter((x) => !(x.child_id === kid && x.guardian_id === g && x.restriction_type === r));
  const on = e.target.type === 'checkbox' ? e.target.checked : e.target.value !== '';
  if (on) db.restrictions.push({ restriction_id: nextId('restriction'), guardian_id: g, child_id: kid, restriction_type: r, restriction_value: r === 'content_filter' ? { enabled: true } : r === 'visibility' ? { posts: 'followers' } : { minutes: +e.target.value } });
  save(); toast('Controls updated');
});
document.addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.target, v = me();
  if (f.id === 'compose') { const t = $('#c-text').value.trim(); if (t) publish(t, 'published'); }
  else if (f.id === 'comment-form' || f.classList.contains('inline-reply')) {
    const input = $('input', f), text = input.value.trim(); if (!text) return;
    const post_id = f.dataset.post ? +f.dataset.post : db.comments.find((c) => c.comment_id === +f.dataset.parent).post_id;
    const parent_id = f.dataset.parent ? +f.dataset.parent : null;
    const c = { comment_id: nextId('comment'), post_id, user_id: v.user_id, parent_id, content: text, created_at: now(), deleted_at: null };
    db.comments.push(c); scanKeywords(text, { comment_id: c.comment_id });
    const post = db.posts.find((p) => p.post_id === post_id);
    notify(post.user_id, v.user_id, 'comment', post_id, c.comment_id);
    save(); rerender(); toast('Reply posted');
  } else if (f.id === 'search-form' || f.id === 'side-search') {
    const q = $('input', f).value.trim(); if (!q) return;
    db.searches.push({ history_id: nextId('history'), user_id: v.user_id, search_content: q.slice(0, 200), searched_at: now() }); save();
    location.hash = '#/search?q=' + encodeURIComponent(q);
  } else if (f.id === 'settings-form') {
    v.display_name = $('#s-name').value.trim() || v.display_name; v.bio = $('#s-bio').value; v.is_private = $('#s-private').checked;
    Object.assign(settings(), { theme: $('#s-theme').value, language: $('#s-lang').value, notify: $('#s-notify').checked, show_status_reference: $('#s-status').checked });
    save(); route(); toast('Changes saved');
  } else if (f.id === 'kw-form') {
    const k = $('#kw').value.trim().toLowerCase();
    if (k && !db.keywords.some((x) => x.keyword === k)) { db.keywords.push({ keyword_id: nextId('keyword'), keyword: k, created_by_admin_id: v.user_id, is_active: true, created_at: now() }); save(); toast('Keyword added'); }
    rerender();
  }
});
document.addEventListener('click', (e) => {
  if (e.target.id === 'c-draft') { const t = $('#c-text').value.trim(); if (t) publish(t, 'draft'); }
  if (e.target.id === 'reset') confirmDialog('Reset demo data?', 'All posts and accounts you created in this browser will be lost.', 'Reset', () => { db = seed(); save(); location.hash = '#/home'; route(); toast('Demo data restored'); });
});

route();
