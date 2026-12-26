// One-off helper: creates (or resets) the first admin account.
// Usage: node --env-file=.env server/create-admin.js you@example.com "Your Name" "YourPassword123"
import bcrypt from "bcryptjs";
import { sql } from "./db.js";

const [, , email, fullName, password] = process.argv;
if (!email || !fullName || !password) {
  console.error('Usage: node --env-file=.env server/create-admin.js <email> "<full name>" "<password>"');
  process.exit(1);
}

const password_hash = await bcrypt.hash(password, 12);

await sql`
  INSERT INTO users (email, full_name, password_hash, role, is_active)
  VALUES (${email.toLowerCase()}, ${fullName}, ${password_hash}, 'admin', true)
  ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash, role = 'admin', is_active = true
`;

console.log(`Admin account ready: ${email}`);
process.exit(0);
