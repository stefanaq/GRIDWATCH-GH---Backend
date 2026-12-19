const express = require("express");
const cors = require("cors");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
require("dotenv").config();

const app = express();
app.use(cors());
app.use(express.json());

//Port number
const PORT = process.env.PORT || 3089;

//importing pool for database connection and jwt for security
const pool = require("./db");
const JWT_PASS = process.env.JWT_PASS || "gridwatch_fallback_secret";


//AUTHENTICATION AND ADMIN MIDDLEWARE
function authenticateToken(req, res, next) {
  const authHeader = req.headers["authorization"];
  const token = authHeader && authHeader.split(" ")[1]; // Expects "Bearer <token>"

  if (!token) {
    return res.status(401).json({ error: "Access denied. Please log in." });
  }

  jwt.verify(token, JWT_PASS, (err, user) => {
    if (err) {
      return res.status(403).json({ error: "Invalid or expired session token." });
    }
    req.user = user; // Contains { id, email, role, name }
    next();
  });
}

function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== "admin") {
    return res.status(403).json({ error: "Admin privileges required." });
  }
  next();
}

// Helper to create a JWT for a user row
function generateToken(user) {
  return jwt.sign(
    { id: user.id, email: user.email, role: user.role, name: user.name },
    JWT_PASS,
    { expiresIn: "7d" }
  );
}

//Database connection checking route
app.get("/api/health", async (req, res) => {
  try {
    const result = await pool.query("SELECT NOW()");
    res.json({ status: "GridWatch GH API Online", db_time: result.rows[0].now });

  } catch (err) {
    console.error("DB Health Error:", err.message);
    res.status(500).json({ error: "Database connection failed" });

  }
});

//AUTH AND USER PROFILE ROUTES - users table
// POST /api/auth/register - Create new user account
app.post("/api/auth/register", async (req, res) => {
  const { name, email, password, city, neighborhood, backup_setup } = req.body;

  if (!name || !email || !password || !neighborhood) {
    return res.status(400).json({ error: "Name, email, password, and neighborhood are required." });
  }

  try {
    const cleanEmail = email.trim().toLowerCase();

    // Check if email already exists in our database
    const existing = await pool.query("SELECT id FROM users WHERE email = $1", [cleanEmail]);
    if (existing.rows.length > 0) {
      return res.status(409).json({ error: "An account with this email already exists." });
    }

    const passwordHash = await bcrypt.hash(password, 10);

    const result = await pool.query(
      `INSERT INTO users (name, email, password_hash, city, neighborhood, backup_setup, role)
       VALUES ($1, $2, $3, $4, $5, $6, 'user')
       RETURNING id, name, email, city, neighborhood, backup_setup, role, created_at`,
      [
        name.trim(),
        cleanEmail,
        passwordHash,
        // (city || "Accra").trim(), - this line is incase i add other cities than accra
        "Accra",
        neighborhood.trim(),
        backup_setup || "None"
      ]
    );

    const user = result.rows[0];
    const token = generateToken(user);

    res.status(201).json({ user, token });
  } catch (err) {
    console.error("Register Error:", err.message);
    res.status(500).json({ error: "Failed to register account." });
  }
});

// POST /api/auth/login - Authenticate an existing user when logging in
app.post("/api/auth/login", async (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ error: "Email and password are required." });
  }

  try {
    const result = await pool.query("SELECT * FROM users WHERE email = $1", [
      email.trim().toLowerCase()
    ]);

    if (result.rows.length === 0) {
      return res.status(401).json({ error: "Invalid email or password." });
    }

    const userRow = result.rows[0];
    const validPassword = await bcrypt.compare(password, userRow.password_hash);

    if (!validPassword) {
      return res.status(401).json({ error: "Invalid email or password." });
    }

    // exclude password_hash before sending user object to frontend
    const user = {
      id: userRow.id,
      name: userRow.name,
      email: userRow.email,
      city: userRow.city,
      neighborhood: userRow.neighborhood,
      backup_setup: userRow.backup_setup,
      role: userRow.role
    };

    const token = generateToken(user);
    res.json({ user, token });
  } catch (err) {
    console.error("Login Error:", err.message);
    res.status(500).json({ error: "Login failed." });
  }
});

// PUT /api/users/me - Update a logged in users data
app.put("/api/users/me", authenticateToken, async (req, res) => {
  const { name, city, neighborhood, backup_setup } = req.body;

  try {
    const result = await pool.query(
      `UPDATE users
       SET name = COALESCE($1, name),
           city = COALESCE($2, city),
           neighborhood = COALESCE($3, neighborhood),
           backup_setup = COALESCE($4, backup_setup)
       WHERE id = $5
       RETURNING id, name, email, city, neighborhood, backup_setup, role`,
      [name, city, neighborhood, backup_setup, req.user.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: "User not found." });
    }

    res.json(result.rows[0]);
  } catch (err) {
    console.error("Update Profile Error:", err.message);
    res.status(500).json({ error: "Failed to update profile." });
  }
});


//REPORTS AND CONFIRMATION ROUTES - reports + report_confirmations
// GET /api/reports - Fetch all reports with author name, upvote count and upvoted_by user IDs
app.get("/api/reports", async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT
        r.id,
        r.user_id,
        u.name AS author_name,
        r.neighborhood,
        r.status,
        r.estimated_duration,
        r.notes,
        r.is_verified,
        r.created_at,
        COUNT(rc.user_id)::int AS upvotes,
        COALESCE(
          ARRAY_AGG(rc.user_id) FILTER (WHERE rc.user_id IS NOT NULL),
          '{}'
        ) AS upvoted_by
      FROM reports r
      JOIN users u ON r.user_id = u.id
      LEFT JOIN report_confirmations rc ON r.id = rc.report_id
      GROUP BY r.id, u.name
      ORDER BY r.created_at DESC
    `);

    res.json(result.rows);
  } catch (err) {
    console.error("Get Reports Error:", err.message);
    res.status(500).json({ error: "Failed to fetch power reports." });
  }
});

// POST /api/reports - Create a new power status report
app.post("/api/reports", authenticateToken, async (req, res) => {
  const { neighborhood, status, estimated_duration, notes, timestamp } = req.body;

  if (!neighborhood || !status) {
    return res.status(400).json({ error: "Neighborhood and power status are required." });
  }

  try {
    const isAdmin = req.user.role === "admin";
    const createdAt = timestamp ? new Date(timestamp) : new Date();

    const insertResult = await pool.query(
      `INSERT INTO reports (user_id, neighborhood, status, estimated_duration, notes, is_verified, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING *`,
      [
        req.user.id,
        neighborhood.trim(),
        status,
        estimated_duration || "Unknown",
        notes || "",
        isAdmin,
        createdAt
      ]
    );

    const newReport = insertResult.rows[0];

    // Automatically record author's initial confirmation of their posted report
    await pool.query(
      `INSERT INTO report_confirmations (user_id, report_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
      [req.user.id, newReport.id]
    );

    res.status(201).json({
      ...newReport,
      author_name: req.user.name,
      upvotes: 1,
      upvoted_by: [req.user.id]
    });
  } catch (err) {
    console.error("Create Report Error:", err.message);
    res.status(500).json({ error: "Failed to publish power status report." });
  }
});

// POST /api/reports/:id/upvote - Toggle confirmation on a report
app.post("/api/reports/:id/upvote", authenticateToken, async (req, res) => {
  const reportId = Number(req.params.id);

  try {
    // Check if user already confirmed this report
    const check = await pool.query(
      `SELECT 1 FROM report_confirmations WHERE user_id = $1 AND report_id = $2`,
      [req.user.id, reportId]
    );

    if (check.rows.length > 0) {
      // Remove confirmation if clicked again
      await pool.query(
        `DELETE FROM report_confirmations WHERE user_id = $1 AND report_id = $2`,
        [req.user.id, reportId]
      );
    } else {
      // Add confirmation
      await pool.query(
        `INSERT INTO report_confirmations (user_id, report_id) VALUES ($1, $2)`,
        [req.user.id, reportId]
      );
    }

    // Return updated upvote count and list
    const updated = await pool.query(
      `SELECT
        COUNT(user_id)::int AS upvotes,
        COALESCE(ARRAY_AGG(user_id) FILTER (WHERE user_id IS NOT NULL), '{}') AS upvoted_by
       FROM report_confirmations
       WHERE report_id = $1`,
      [reportId]
    );

    res.json({ id: reportId, ...updated.rows[0] });
  } catch (err) {
    console.error("Upvote Error:", err.message);
    res.status(500).json({ error: "Failed to toggle report confirmation." });
  }
});

//SAFETY TIPS & USER BOOKMARKS ROUTES - tips + user_bookmarks
// GET /api/tips - Fetch all official safety and energysaving guides
app.get("/api/tips", async (req, res) => {
  try {
    const result = await pool.query(`SELECT * FROM tips ORDER BY created_at DESC`);
    res.json(result.rows);
  } catch (err) {
    console.error("Get Tips Error:", err.message);
    res.status(500).json({ error: "Failed to fetch safety tips." });
  }
});

// GET /api/bookmarks - Fetch array of tip IDs bookmarked by logged-in user
app.get("/api/bookmarks", authenticateToken, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT tip_id FROM user_bookmarks WHERE user_id = $1`,
      [req.user.id]
    );
    const tipIds = result.rows.map((row) => row.tip_id);
    res.json(tipIds);
  } catch (err) {
    console.error("Get Bookmarks Error:", err.message);
    res.status(500).json({ error: "Failed to fetch bookmarks." });
  }
});

// POST /api/bookmarks/:tipId - Toggle bookmark on a safety guide
app.post("/api/bookmarks/:tipId", authenticateToken, async (req, res) => {
  const tipId = Number(req.params.tipId);

  try {
    const check = await pool.query(
      `SELECT 1 FROM user_bookmarks WHERE user_id = $1 AND tip_id = $2`,
      [req.user.id, tipId]
    );

    if (check.rows.length > 0) {
      await pool.query(
        `DELETE FROM user_bookmarks WHERE user_id = $1 AND tip_id = $2`,
        [req.user.id, tipId]
      );
    } else {
      await pool.query(
        `INSERT INTO user_bookmarks (user_id, tip_id) VALUES ($1, $2)`,
        [req.user.id, tipId]
      );
    }

    const updated = await pool.query(
      `SELECT tip_id FROM user_bookmarks WHERE user_id = $1`,
      [req.user.id]
    );
    res.json(updated.rows.map((row) => row.tip_id));
  } catch (err) {
    console.error("Toggle Bookmark Error:", err.message);
    res.status(500).json({ error: "Failed to update bookmark." });
  }
});

// ADMIN MODERATION AND METRICS ROUTES - Admin
// GET /api/admin/metrics - Platform statistics for admin dashboard
app.get("/api/admin/metrics", authenticateToken, requireAdmin, async (req, res) => {
  try {
    const totalReportsRes = await pool.query(`SELECT COUNT(*)::int AS count FROM reports`);
    const activeAreasRes = await pool.query(
      `SELECT COUNT(DISTINCT neighborhood)::int AS count FROM reports WHERE status = 'Outage'`
    );
    const totalUsersRes = await pool.query(`SELECT COUNT(*)::int AS count FROM users`);

    res.json({
      totalReports: totalReportsRes.rows[0].count,
      activeOutageAreas: activeAreasRes.rows[0].count,
      registeredUsers: totalUsersRes.rows[0].count
    });
  } catch (err) {
    console.error("Admin Metrics Error:", err.message);
    res.status(500).json({ error: "Failed to load admin metrics." });
  }
});

// PATCH /api/reports/:id/verify - Toggle is_verified flag on a report
app.patch("/api/reports/:id/verify", authenticateToken, requireAdmin, async (req, res) => {
  const reportId = Number(req.params.id);

  try {
    const result = await pool.query(
      `UPDATE reports
       SET is_verified = NOT is_verified
       WHERE id = $1
       RETURNING *`,
      [reportId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Report not found." });
    }

    res.json(result.rows[0]);
  } catch (err) {
    console.error("Verify Report Error:", err.message);
    res.status(500).json({ error: "Failed to toggle report verification." });
  }
});

// DELETE /api/reports/:id - Delete spam or invalid report
app.delete("/api/reports/:id", authenticateToken, requireAdmin, async (req, res) => {
  const reportId = Number(req.params.id);

  try {
    const result = await pool.query(`DELETE FROM reports WHERE id = $1 RETURNING id`, [reportId]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Report not found." });
    }

    res.json({ deleted: true, id: reportId });
  } catch (err) {
    console.error("Delete Report Error:", err.message);
    res.status(500).json({ error: "Failed to delete report." });
  }
});

// POST /api/tips - Publish a new safety advisory
app.post("/api/tips", authenticateToken, requireAdmin, async (req, res) => {
  const { title, category, content } = req.body;

  if (!title || !category || !content) {
    return res.status(400).json({ error: "Title, category, and content are required." });
  }

  try {
    const result = await pool.query(
      `INSERT INTO tips (title, category, content, is_official, created_by)
       VALUES ($1, $2, $3, TRUE, $4)
       RETURNING *`,
      [title.trim(), category, content.trim(), req.user.id]
    );

    res.status(201).json(result.rows[0]);
  } catch (err) {
    console.error("Create Tip Error:", err.message);
    res.status(500).json({ error: "Failed to publish safety advisory." });
  }
});

//START SERVER
app.listen(PORT, () => {
  console.log(`GridWatch GH backend running on http://localhost:${PORT}`);
});