# GridWatch GH

## PROJECT OVERVIEW
GridWatch GH is a full-stack community web application built for tracking live power outages and voltage fluctuations across neighborhoods in Accra, Ghana. Developed as an End of Semester Web Technologies project (CS3139), the app lets residents register accounts, submit real-time power status reports, confirm local updates, browse and bookmark official safety and energy-saving guides, and manage their neighborhood preferences. An admin moderation dashboard is included for tracking platform metrics, verifying or deleting reports, and publishing official safety advisories.

**Tech Stack:**
- **Frontend:** Raw HTML, CSS, and vanilla JavaScript (multi-page architecture)
- **Backend:** Node.js and Express REST API with bcrypt password hashing and JWT authentication
- **Database:** PostgreSQL hosted on Render and managed via pgAdmin
- **Hosting:** GitHub Pages (Frontend) and Render (Backend)

---

## DEPLOYMENT AND REPOSITORY LINKS
- **Frontend Live App (GitHub Pages):** https://stefanaq.github.io/GRIDWATCH-GH---Frontend/
- **Backend Live API (Render):** https://gridwatch-gh-backend-u95h.onrender.com/ 
> **Note:** Add /api/health to check status
- **Frontend GitHub Repository:** https://github.com/stefanaq/GRIDWATCH-GH---Frontend
- **Backend GitHub Repository:** https://github.com/stefanaq/GRIDWATCH-GH---Backend

> **Note:** Render's free tier puts inactive backend services to sleep after 15 minutes. The very first login or report request may take 30 to 50 seconds to wake the server up.

---

## LOGIN DETAILS (ADMIN ACCOUNT)
- **Email:** `tim@gmail.com`
- **Password:** `tim123`
- **Role:** `admin`

---

## FEATURE CHECKLIST
- [x] User registration and login with bcrypt password hashing and JWT authentication
- [x] Enforced Accra city selection during registration and profile updates
- [x] Live community power status feed with color-coded status borders (Red for Outage, Amber for Low Voltage, Green for Power On)
- [x] Filter live feed by Accra neighborhood, power status, and recency (1h, 6h, 24h)
- [x] Neighborhood summary widget showing latest status trend for the logged-in user's area
- [x] Submit new power status reports with neighborhood autocomplete, status, estimated duration, notes, and timestamp
- [x] Confirm community reports (prevented duplicates via PostgreSQL junction table)
- [x] Safety and energy-saving tips page with category filtering and user bookmarking
- [x] Profile page to edit user details/backup setup, manage bookmarked guides, and view submitted report history
- [x] Admin moderation dashboard with live platform metrics, report verification, spam deletion, and publishing official advisories
- [x] Custom branding with GridWatchLogo.svg, favicon, and responsive dark-theme layout

---

## INSTALLATION INSTRUCTIONS FOR RUNNING IT LOCALLY

**Prerequisites:**
- Node.js installed on your machine
- PostgreSQL database (local or Render external connection URL)
- pgAdmin 4 (optional, for managing tables)
- VS Code with Live Server extension (for running the frontend)

### Backend Setup
1. Clone the backend repository and open a terminal inside the `Back-end` folder.
2. Run: `npm install`
3. Create a `.env` file in the root of the `Back-end` folder with the following values:
```env
DATABASE_URL=your_postgresql_external_connection_url
JWT_PASS=your_jwt_secret_string
PORT=3089
```
4. Create the 5 required tables in PostgreSQL (`users`, `reports`, `report_confirmations`, `tips`, `user_bookmarks`) using pgAdmin's Query Tool:
```sql
CREATE TABLE users (
  id SERIAL PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(255) UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  city VARCHAR(100) NOT NULL DEFAULT 'Accra',
  neighborhood VARCHAR(100) NOT NULL,
  backup_setup VARCHAR(100) DEFAULT 'None',
  role VARCHAR(20) NOT NULL DEFAULT 'user',
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE reports (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  neighborhood VARCHAR(100) NOT NULL,
  status VARCHAR(50) NOT NULL,
  estimated_duration VARCHAR(100) DEFAULT 'Unknown',
  notes TEXT DEFAULT '',
  is_verified BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE report_confirmations (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  report_id INTEGER NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, report_id)
);

CREATE TABLE tips (
  id SERIAL PRIMARY KEY,
  title VARCHAR(255) NOT NULL,
  category VARCHAR(100) NOT NULL,
  content TEXT NOT NULL,
  is_official BOOLEAN NOT NULL DEFAULT TRUE,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE user_bookmarks (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tip_id INTEGER NOT NULL REFERENCES tips(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, tip_id)
);
```
5. Insert starter safety tips into the `tips` table if starting from an empty database.
6. Start the backend server by running: `node index.js`
7. Verify the API is online by visiting http://localhost:3089/api/health in your browser.
8. To set an existing user account as an admin in PostgreSQL, run the following command in pgAdmin's Query Tool (replace the email with the registered account's email):
```sql
UPDATE users SET role = 'admin' WHERE email = 'your-email@example.com';
```

### Frontend Setup
1. Clone the frontend repository and open the `Front-end` folder in VS Code.
2. Open `js/api.js` and make sure `API_BASE_URL` is set to: `http://localhost:3089/api`
3. Open `index.html` using Live Server (or another local static server).
4. Register a new user account on `auth-register.html` or log in with the admin credentials above.
5. To promote any registered account to admin, run this in pgAdmin:
```sql
UPDATE users SET role = 'admin' WHERE email = 'your-email@example.com';
```

---

## AI ACCOUNTABILITY AND ATTRIBUTION LOG

**AI Tool Used:**
Only Gemini

**Tasks Assisted by AI:**
- **CSS styling and layout:** helped with the dark navy and amber color palette, colorcoded left borders for outage/low voltage/power on report cards, responsive filter bar layout, table styling, and admin stat cards.
- **Backend code:** assisted with setting up password hashing using bcrypt, JWT authentication and admin authorization middleware, structuring Express route paths for all 5 tables, and configuring the PostgreSQL connection pool with SSL for Render.
- **Frontend JavaScript:** assisted with replacing mock localStorage logic with `fetch()` requests in `api.js`, wiring up authentication and dynamic DOM rendering across the feed, tips, profile, and admin pages.
- **Formatting this README file:** helped me to format the markdown in this file to make it look good. The plaintext one was very hard on the eyes.

**What I Modified and Verified Myself:**
- Set up the Render PostgreSQL database, connected pgAdmin, and created and managed all 5 relational tables.
- Configured environment variables (`.env` and `.gitignore`), separated the frontend and backend into their own repositories, and handled deployment setup.
- Enforced Accra as the only city on account creation and profile pages.
- Selected and customized theGridWatchLogo.svg branding and favicon across the site.(i used https://logoipsum.com/ to make it)
- Tested all pages and database operations locally and verified rows directly in pgAdmin.

**Personal Reflection:**
During local testing, I ran into an issue where registering a new user seemed to succeed on the frontend, but the postgreSQL users table remained empty even though the database connection had succeeded. Checking the code showed that `auth.js` was still running the old localStorage logic instead of sending requests through the GridWatchAPI, and `report.html` also had a missing `id` attribute on the neighborhood input that prevented publishing reports. A design choice i made was to enforce the city of all user accounts to Accra only to simplify the listing of the areas. I felt lsiting the areas would become way too cumbersome if i did not do it so i made the fields read only and made it so the backend would only register users city as Accra.