// POST /api/data
// Body: { moodleUrl, token }
// Fetches courses, upcoming assignments/due dates, and grades in one go.

async function callMoodle(base, token, wsfunction, extraParams = {}) {
  const params = new URLSearchParams({
    wstoken: token,
    wsfunction,
    moodlewsrestformat: "json",
    ...extraParams,
  });
  const r = await fetch(`${base}/webservice/rest/server.php?${params.toString()}`);
  const data = await r.json();
  if (data.exception) throw new Error(data.message || data.exception);
  return data;
}

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  const { moodleUrl, token } = req.body || {};
  if (!moodleUrl || !token) return res.status(400).json({ error: "Missing moodleUrl or token" });
  const base = moodleUrl.replace(/\/+$/, "");

  try {
    const siteInfo = await callMoodle(base, token, "core_webservice_get_site_info");
    const userid = siteInfo.userid;

    const [coursesRaw, eventsRaw] = await Promise.all([
      callMoodle(base, token, "core_enrol_get_users_courses", { userid }),
      callMoodle(base, token, "core_calendar_get_action_events_by_timesort", {
        "timesortfrom": Math.floor(Date.now() / 1000) - 60 * 60 * 24 * 14, // include last 2 weeks (recently overdue)
        "limitnum": 100,
      }),
    ]);

    const courses = (coursesRaw || [])
      .filter((c) => c.visible !== 0)
      .map((c) => ({ id: c.id, name: c.fullname, shortName: c.shortname }));

    // Grades per course (in parallel, best-effort — a failure on one course shouldn't break everything)
    const gradeResults = await Promise.all(
      courses.map((c) =>
        callMoodle(base, token, "gradereport_user_get_grade_items", { courseid: c.id, userid })
          .then((d) => ({ courseId: c.id, data: d }))
          .catch(() => ({ courseId: c.id, data: null }))
      )
    );

    const grades = [];
    for (const { courseId, data } of gradeResults) {
      const course = courses.find((c) => c.id === courseId);
      const items = data?.usergrades?.[0]?.gradeitems || [];
      for (const item of items) {
        if (item.itemtype === "course") continue; // skip the course-total row, shown separately
        if (item.gradeformatted == null || item.gradeformatted === "-") continue;
        grades.push({
          courseId,
          courseName: course?.name || "",
          itemName: item.itemname,
          grade: item.gradeformatted?.trim(),
          percentage: item.percentageformatted?.trim() || null,
          feedback: item.feedback?.replace(/<[^>]+>/g, "").trim() || null,
        });
      }
    }

    // Course totals (separate pass so it's included even though we skipped it above)
    const courseTotals = {};
    for (const { courseId, data } of gradeResults) {
      const items = data?.usergrades?.[0]?.gradeitems || [];
      const totalRow = items.find((i) => i.itemtype === "course");
      if (totalRow && totalRow.gradeformatted && totalRow.gradeformatted !== "-") {
        courseTotals[courseId] = {
          grade: totalRow.gradeformatted.trim(),
          percentage: totalRow.percentageformatted?.trim() || null,
        };
      }
    }

    const now = Math.floor(Date.now() / 1000);
    const events = (eventsRaw.events || []).map((e) => ({
      id: e.id,
      name: e.name,
      courseName: e.course?.fullname || "",
      courseId: e.course?.id || null,
      dueTimestamp: e.timesort,
      overdue: e.timesort < now,
      url: e.url,
      description: (e.description || "").replace(/<[^>]+>/g, "").trim().slice(0, 240),
    }));
    events.sort((a, b) => a.dueTimestamp - b.dueTimestamp);

    return res.status(200).json({
      user: { id: userid, fullname: siteInfo.fullname },
      courses,
      courseTotals,
      events,
      grades,
      fetchedAt: Date.now(),
    });
  } catch (err) {
    return res.status(500).json({ error: err.message || "Failed to load Moodle data." });
  }
}
