#!/usr/bin/env node
const inquirer = require("inquirer");
const chalk = require("chalk");
const figlet = require("figlet");
const fs = require("fs");
const axios = require("axios");

// Banner
console.log(chalk.cyan(figlet.textSync("IG BOT", { horizontalLayout: "full" })));

// === Helper headers ===
function makeHeaders(sessionid, csrftoken, includeCsrf = true) {
  const cookieParts = [`sessionid=${sessionid}`];
  if (csrftoken) cookieParts.push(`csrftoken=${csrftoken}`);
  const headers = {
    "User-Agent":
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/116.0.0.0 Safari/537.36",
    "Accept": "*/*",
    "Accept-Language": "en-US,en;q=0.9",
    "X-IG-App-ID": "936619743392459",
    "X-Requested-With": "XMLHttpRequest",
    "Referer": "https://www.instagram.com/",
    "Origin": "https://www.instagram.com",
    "Cookie": cookieParts.join("; "),
  };
  if (includeCsrf && csrftoken) headers["X-CSRFToken"] = csrftoken;
  return headers;
}

// === Core IG request ===
async function igGet(url, sessionid, csrftoken) {
  const res = await axios.get(url, {
    headers: makeHeaders(sessionid, csrftoken, true),
    validateStatus: (s) => s < 500,
    timeout: 20000,
  });
  return res.data;
}

async function pagedList(urlBase, sessionid, csrftoken) {
  let accum = [];
  let next = null;
  while (true) {
    const url = urlBase + (next ? `&max_id=${next}` : "");
    const data = await igGet(url, sessionid, csrftoken);
    if (!data?.users) break;
    accum = accum.concat(data.users.map((u) => ({ id: u.pk, username: u.username })));
    next = data.next_max_id;
    if (!next) break;
    await new Promise((r) => setTimeout(r, 1500));
  }
  return accum;
}

async function getUserId(username, sessionid, csrftoken) {
  const url = `https://i.instagram.com/api/v1/users/web_profile_info/?username=${username}`;
  const data = await igGet(url, sessionid, csrftoken);
  if (!data?.data?.user) throw new Error("❌ Tidak bisa ambil userId (username salah atau cookies invalid).");
  return data.data.user.id;
}

async function getFollowers(userId, sessionid, csrftoken) {
  return pagedList(`https://i.instagram.com/api/v1/friendships/${userId}/followers/?count=200`, sessionid, csrftoken);
}
async function getFollowing(userId, sessionid, csrftoken) {
  return pagedList(`https://i.instagram.com/api/v1/friendships/${userId}/following/?count=200`, sessionid, csrftoken);
}

// === Ambil daftar tidak follow balik ===
async function getNotFollowBack(username, sessionid, csrftoken) {
  const userId = await getUserId(username, sessionid, csrftoken);
  const followers = await getFollowers(userId, sessionid, csrftoken);
  const following = await getFollowing(userId, sessionid, csrftoken);

  const followerSet = new Set(followers.map((u) => u.username));
  const notFollowingBack = following.filter((u) => !followerSet.has(u.username));

  fs.writeFileSync("not_follow_back.json", JSON.stringify(notFollowingBack, null, 2));
  return notFollowingBack;
}

// === Unfollow ===
async function unfollow(userId, username, sessionid, csrftoken) {
  try {
    const res = await axios.post(
      `https://i.instagram.com/api/v1/friendships/destroy/${userId}/`,
      {},
      {
        headers: makeHeaders(sessionid, csrftoken, true),
        validateStatus: (s) => s < 500,
      }
    );
    if (res.status === 200 && (res.data?.status === "ok" || res.data?.result === "ok")) {
      return true;
    }
    console.log(`⚠️ Gagal unfollow ${username}:`, res.status, res.data);
    return false;
  } catch (err) {
    console.log(`❌ Error unfollow ${username}:`, err.message);
    return false;
  }
}

// === Menu Auto Unfollow ===
async function autoUnfollow() {
  const { username, sessionid, csrftoken } = await inquirer.prompt([
    { type: "input", name: "username", message: "Masukkan username IG:" },
    { type: "input", name: "sessionid", message: "Masukkan sessionid IG:" },
    { type: "input", name: "csrftoken", message: "Masukkan csrftoken IG:" },
  ]);

  let notFollowBack;

  if (fs.existsSync("./not_follow_back.json") && fs.statSync("./not_follow_back.json").size > 5) {
    try {
      notFollowBack = JSON.parse(fs.readFileSync("./not_follow_back.json", "utf8"));
      console.log(chalk.blue(`📂 Memuat ${notFollowBack.length} akun dari not_follow_back.json`));
    } catch {
      console.log(chalk.red("❌ File JSON korup, ambil ulang dari IG..."));
      notFollowBack = await getNotFollowBack(username, sessionid, csrftoken);
    }
  } else {
    console.log(chalk.yellow("⏳ File belum ada atau kosong, ambil daftar dari IG..."));
    notFollowBack = await getNotFollowBack(username, sessionid, csrftoken);
    console.log(chalk.blue(`📂 File not_follow_back.json dibuat (${notFollowBack.length} akun)`));
  }

  console.log(chalk.red(`🚀 Mulai unfollow ${notFollowBack.length} akun...`));
  for (const user of notFollowBack) {
    const ok = await unfollow(user.id, user.username, sessionid, csrftoken);
    if (ok) console.log(chalk.green(`✔️ Unfollowed ${user.username}`));
    await new Promise((r) => setTimeout(r, 5000));
  }
}

// === Menu lihat daftar ===
async function showFromFile() {
  if (fs.existsSync("not_follow_back.json") && fs.statSync("not_follow_back.json").size > 5) {
    try {
      const data = JSON.parse(fs.readFileSync("not_follow_back.json", "utf8"));
      console.log(chalk.green(`📋 Daftar (${data.length} akun):`));
      data.forEach((u) => console.log("- " + u.username));
    } catch {
      console.log(chalk.red("❌ File JSON korup, silakan ambil ulang daftar dari IG."));
    }
  } else {
    console.log(chalk.red("❌ File not_follow_back.json belum ada, jalankan menu 'Ambil daftar' dulu."));
  }
}


// === Main menu ===
async function mainMenu() {
  const { menu } = await inquirer.prompt([
    {
      type: "list",
      name: "menu",
      message: "Pilih menu:",
      choices: [
        "📋 Ambil / Update daftar tidak follow balik",
        "🚀 Auto Unfollow",
        "📂 Lihat daftar dari JSON",
        "❌ Keluar",
      ],
    },
  ]);

  if (menu === "📋 Ambil / Update daftar tidak follow balik") {
    const { username, sessionid, csrftoken } = await inquirer.prompt([
      { type: "input", name: "username", message: "Masukkan username IG:" },
      { type: "input", name: "sessionid", message: "Masukkan sessionid IG:" },
      { type: "input", name: "csrftoken", message: "Masukkan csrftoken IG:" },
    ]);
    console.log(chalk.yellow("⏳ Mengambil data dari IG..."));
    const notFollowBack = await getNotFollowBack(username, sessionid, csrftoken);
    console.log(chalk.green(`✅ ${notFollowBack.length} akun tidak follow balik.`));
  } else if (menu === "🚀 Auto Unfollow") {
    await autoUnfollow();
  } else if (menu === "📂 Lihat daftar dari JSON") {
    await showFromFile();
  } else {
    console.log(chalk.red("Keluar..."));
    process.exit();
  }

  await mainMenu(); // kembali ke menu
}

mainMenu();

