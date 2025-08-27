const fs = require("fs");
const axios = require("axios");

async function igRequest(url, sessionid) {
  const res = await axios.get(url, {
    headers: {
      "User-Agent": "Mozilla/5.0",
      "Cookie": `sessionid=${sessionid};`,
      "X-IG-App-ID": "936619743392459",
      "Accept": "*/*"
    }
  });
  return res.data;
}

async function getUserId(username, sessionid) {
  const url = `https://i.instagram.com/api/v1/users/web_profile_info/?username=${username}`;
  const res = await axios.get(url, {
    headers: {
      "User-Agent": "Mozilla/5.0",
      "Cookie": `sessionid=${sessionid};`,
      "X-IG-App-ID": "936619743392459",
      "Accept": "*/*"
    }
  });
  return res.data.data.user.id;
}

async function getFollowers(userId, sessionid) {
  let followers = [];
  let next = null;
  let hasNext = true;

  while (hasNext) {
    const data = await igRequest(
      `https://i.instagram.com/api/v1/friendships/${userId}/followers/?count=200${next ? "&max_id=" + next : ""}`,
      sessionid
    );
    followers = followers.concat(data.users.map(u => ({ id: u.pk, username: u.username })));
    hasNext = !!data.next_max_id;
    next = data.next_max_id;
  }

  return followers;
}

async function getFollowing(userId, sessionid) {
  let following = [];
  let next = null;
  let hasNext = true;

  while (hasNext) {
    const data = await igRequest(
      `https://i.instagram.com/api/v1/friendships/${userId}/following/?count=200${next ? "&max_id=" + next : ""}`,
      sessionid
    );
    following = following.concat(data.users.map(u => ({ id: u.pk, username: u.username })));
    hasNext = !!data.next_max_id;
    next = data.next_max_id;
  }

  return following;
}

// Cari yang tidak follow balik
async function getNotFollowBack(username, sessionid) {
  const userId = await getUserId(username, sessionid);
  const followers = await getFollowers(userId, sessionid);
  const following = await getFollowing(userId, sessionid);

  const followerUsernames = new Set(followers.map(u => u.username));
  const notFollowingBack = following.filter(u => !followerUsernames.has(u.username));

  // simpan otomatis ke JSON
  fs.writeFileSync("not_follow_back.json", JSON.stringify(notFollowingBack, null, 2));
  return notFollowingBack;
}

module.exports = { getNotFollowBack };
