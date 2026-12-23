// One-time step for the hosting PREVIEW only. Adds one Admin who must choose a new password at first sign-in.
// The details come from two temporary hosting secrets; without them nothing happens.
import { readyDb } from './db.mjs';

export async function addAdminOnce() {
  try {
    const email = process.env.CASA_ONE_TIME_EMAIL?.trim().toLowerCase();
    const parts = process.env.CASA_ONE_TIME_KEY?.trim().split('.') ?? [];
    if (!email || parts.length !== 2 || !/^[a-f0-9]{32}$/.test(parts[0]) || !/^[a-f0-9]{128}$/.test(parts[1])) return console.log('one-time-admin: no details, nothing changed');
    const db = await readyDb();
    if (!db) return console.log('one-time-admin: no database');
    const [[existing]] = await db.execute('SELECT role FROM admin_users WHERE email=?', [email]);
    if (existing) return console.log(`one-time-admin: already exists as ${existing.role}, nothing changed`);
    await db.execute("INSERT INTO admin_users (email,password_hash,display_name,role,active,must_change_password) VALUES (?,?,'Casa Hijama','SUPER_ADMIN',1,1)",
      [email, `scrypt$${parts[0]}$${parts[1]}`]);
    console.log('one-time-admin: created');
  } catch (error) { console.log(`one-time-admin: failed ${error.code || error.name}`); }
}
