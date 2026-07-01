// POST /api/login
// Body: { moodleUrl: "https://school.moodle.com", username, password }
// Exchanges credentials for a Moodle "mobile app" web service token.
// This is the exact same flow the official Moodle app uses, so it does not
// require the user (or an admin) to pre-generate any token.

function normalizeUrl(raw) {
  let url = raw.trim();
  if (!/^https?:\/\//i.test(url)) url = "https://" + url;
  return url.replace(/\/+$/, "");
}

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  const { moodleUrl, username, password } = req.body || {};
  if (!moodleUrl || !username || !password) {
    return res.status(400).json({ error: "Missing moodleUrl, username, or password" });
  }

  const base = normalizeUrl(moodleUrl);
  const tokenUrl =
    `${base}/login/token.php?service=moodle_mobile_app` +
    `&username=${encodeURIComponent(username)}` +
    `&password=${encodeURIComponent(password)}`;

  try {
    const r = await fetch(tokenUrl);
    const data = await r.json();

    if (data.error) {
      // Common case: mobile web services not enabled by the school's admin.
      const hint = /disabled|not enabled|Web services/i.test(data.error)
        ? " Your school's Moodle may not have the mobile app service enabled — check with an admin or IT support."
        : "";
      return res.status(401).json({ error: data.error + hint });
    }
    if (!data.token) {
      return res.status(401).json({ error: "Login failed. Check your username, password, and Moodle site address." });
    }

    return res.status(200).json({ token: data.token, moodleUrl: base });
  } catch (err) {
    return res.status(500).json({ error: "Could not reach that Moodle site. Double-check the URL." });
  }
}
