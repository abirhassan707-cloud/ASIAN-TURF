require("dotenv").config();
const express = require("express");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const session = require("express-session");
const SQLiteStore = require("connect-sqlite3")(session);
const bcrypt = require("bcryptjs");
const Database = require("better-sqlite3");
const path = require("path");
const fs = require("fs");

const app = express();
const PORT = Number(process.env.PORT || 3000);
if (process.env.NODE_ENV === "production" && (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32)) {
  console.error("SESSION_SECRET must be set to a random value of at least 32 characters in production.");
  process.exit(1);
}
const dataDir = process.env.DATA_DIR || path.join(__dirname, "data");
fs.mkdirSync(dataDir, { recursive: true });
const db = new Database(path.join(dataDir, "asian-turf.sqlite"));
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

db.exec(`
CREATE TABLE IF NOT EXISTS admins (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 name TEXT NOT NULL,
 username TEXT NOT NULL UNIQUE,
 password_hash TEXT NOT NULL,
 role TEXT NOT NULL DEFAULT 'admin',
 active INTEGER NOT NULL DEFAULT 1,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS bookings (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 customer_name TEXT NOT NULL,
 phone TEXT NOT NULL,
 booking_date TEXT NOT NULL,
 slot_index INTEGER NOT NULL,
 slot_label TEXT NOT NULL,
 base_price INTEGER NOT NULL,
 surcharge INTEGER NOT NULL DEFAULT 0,
 total_price INTEGER NOT NULL,
 advance_due INTEGER NOT NULL,
 payment_method TEXT NOT NULL,
 trx_id TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'pending',
 admin_note TEXT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 reviewed_by INTEGER,
 reviewed_at TEXT,
 UNIQUE(booking_date, slot_index),
 FOREIGN KEY(reviewed_by) REFERENCES admins(id)
);
CREATE TABLE IF NOT EXISTS audit_log (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 admin_id INTEGER,
 action TEXT NOT NULL,
 booking_id INTEGER,
 details TEXT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(admin_id) REFERENCES admins(id)
);
`);

const adminSeed = [
 ["ADMIN1_NAME","ADMIN1_USERNAME","ADMIN1_PASSWORD"],
 ["ADMIN2_NAME","ADMIN2_USERNAME","ADMIN2_PASSWORD"],
 ["ADMIN3_NAME","ADMIN3_USERNAME","ADMIN3_PASSWORD"],
 ["ADMIN4_NAME","ADMIN4_USERNAME","ADMIN4_PASSWORD"]
];
const count = db.prepare("SELECT COUNT(*) AS n FROM admins").get().n;
if (count === 0) {
  for (const [n,u,p] of adminSeed) {
    const name = process.env[n], username = process.env[u], password = process.env[p];
    if (!name || !username || !password || password.startsWith("CHANGE_THIS")) {
      console.error("Admin setup incomplete. Copy .env.example to .env and set all four admin names, usernames and strong passwords.");
      process.exit(1);
    }
    db.prepare("INSERT INTO admins(name,username,password_hash,role) VALUES(?,?,?,?)")
      .run(name, username, bcrypt.hashSync(password, 12), username === process.env.ADMIN4_USERNAME ? "manager" : "partner");
  }
}

app.disable("x-powered-by");
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "20kb" }));
app.use(express.urlencoded({ extended: false, limit: "20kb" }));
app.use(session({
  store: new SQLiteStore({ db: "sessions.sqlite", dir: dataDir }),
  secret: process.env.SESSION_SECRET || "local-development-secret-change-before-deploy",
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production",
    maxAge: 8 * 60 * 60 * 1000
  }
}));
app.use("/api/admin/login", rateLimit({ windowMs: 15*60*1000, limit: 10, standardHeaders: true, legacyHeaders: false }));
app.use(express.static(path.join(__dirname, "public")));

const slots = [
 ["06:00–07:30",1000],["07:30–09:00",1000],["09:00–10:30",1000],
 ["10:30–12:00",1000],["12:00–13:30",1000],["13:30–15:00",1000],
 ["15:00–16:30",1500],["16:30–18:00",1500],
 ["18:00–19:30",2000],["19:30–21:00",2000],["21:00–22:30",2000],
 ["22:30–00:00",2000],["00:00–01:30",2000],["01:30–03:00",2000],
 ["03:00–04:30",2000],["04:30–06:00",2000]
];
function surchargeFor(date) {
  const day = new Date(`${date}T12:00:00+06:00`).getDay();
  return day === 4 || day === 5 ? 500 : 0;
}
function validDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s || "")) return false;
  const d = new Date(`${s}T00:00:00+06:00`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0,10) === s;
}
function publicSlots(date) {
  const booked = new Map(db.prepare("SELECT slot_index,status FROM bookings WHERE booking_date=? AND status IN ('pending','confirmed')").all(date).map(x => [x.slot_index,x.status]));
  const extra = surchargeFor(date);
  return slots.map(([label,base],i) => ({
    index:i, label, originalPrice:Math.round(base/0.8), basePrice:base, surcharge:extra, price:base+extra,
    status: booked.has(i) ? "unavailable" : "available"
  }));
}
function requireAdmin(req,res,next) {
  if (!req.session.admin) return res.status(401).json({error:"লগইন প্রয়োজন"});
  next();
}
function audit(adminId, action, bookingId, details) {
  db.prepare("INSERT INTO audit_log(admin_id,action,booking_id,details) VALUES(?,?,?,?)")
    .run(adminId,action,bookingId,details || "");
}

app.get("/api/config", (req,res) => res.json({
  brand:"ASIAN TURF", location:"পাকুন্দা, সোনারগাঁও, নারায়ণগঞ্জ",
  paymentNumber:process.env.PAYMENT_NUMBER || "01916736706",
  contacts:[process.env.CONTACT_1 || "01805532244",process.env.CONTACT_2 || "01916736706",process.env.CONTACT_3 || "01872205148"]
}));
app.get("/api/slots/:date", (req,res) => {
  if (!validDate(req.params.date)) return res.status(400).json({error:"তারিখ সঠিক নয়"});
  res.json({date:req.params.date, slots:publicSlots(req.params.date)});
});
app.post("/api/bookings", (req,res) => {
  const {name,phone,date,slotIndex,paymentMethod,trxId} = req.body || {};
  if (!name || name.trim().length < 2 || name.length > 90) return res.status(400).json({error:"সঠিক নাম লিখুন"});
  if (!/^[0-9+\-\s]{10,18}$/.test(phone || "")) return res.status(400).json({error:"সঠিক মোবাইল নম্বর লিখুন"});
  if (!validDate(date) || date < new Date().toLocaleDateString("en-CA",{timeZone:"Asia/Dhaka"})) return res.status(400).json({error:"সঠিক ভবিষ্যৎ তারিখ নির্বাচন করুন"});
  if (!Number.isInteger(Number(slotIndex)) || Number(slotIndex)<0 || Number(slotIndex)>=slots.length) return res.status(400).json({error:"স্লট নির্বাচন করুন"});
  if (!["bKash Personal","Nagad Personal"].includes(paymentMethod)) return res.status(400).json({error:"পেমেন্ট মাধ্যম নির্বাচন করুন"});
  if (!trxId || trxId.trim().length < 4 || trxId.length > 80) return res.status(400).json({error:"সঠিক TrxID লিখুন"});
  const i=Number(slotIndex), [label,base]=slots[i], surcharge=surchargeFor(date), total=base+surcharge, advance=Math.round(total*.30);
  try {
    const result=db.prepare(`INSERT INTO bookings(customer_name,phone,booking_date,slot_index,slot_label,base_price,surcharge,total_price,advance_due,payment_method,trx_id)
      VALUES(?,?,?,?,?,?,?,?,?,?,?)`).run(name.trim(),phone.trim(),date,i,label,base,surcharge,total,advance,paymentMethod,trxId.trim());
    res.status(201).json({message:"বুকিং অনুরোধ জমা হয়েছে। পেমেন্ট যাচাইয়ের পর নিশ্চিত করা হবে।",bookingId:result.lastInsertRowid,total,advance,status:"pending"});
  } catch(e) {
    if (String(e.code).includes("SQLITE_CONSTRAINT")) return res.status(409).json({error:"এই স্লটটি ইতিমধ্যে অন্য গ্রাহক বুক করেছেন। অন্য স্লট নির্বাচন করুন।"});
    console.error(e); res.status(500).json({error:"সার্ভারে সমস্যা হয়েছে"});
  }
});

app.post("/api/admin/login", (req,res) => {
  const {username,password}=req.body || {};
  const admin=db.prepare("SELECT * FROM admins WHERE username=? AND active=1").get(String(username||""));
  if (!admin || !bcrypt.compareSync(String(password||""),admin.password_hash)) return res.status(401).json({error:"ইউজারনেম অথবা পাসওয়ার্ড সঠিক নয়"});
  req.session.regenerate(err=>{
    if(err) return res.status(500).json({error:"লগইন করা যায়নি"});
    req.session.admin={id:admin.id,name:admin.name,username:admin.username,role:admin.role};
    res.json({admin:req.session.admin});
  });
});
app.post("/api/admin/logout", requireAdmin, (req,res)=>req.session.destroy(()=>res.json({ok:true})));
app.get("/api/admin/me", requireAdmin,(req,res)=>res.json({admin:req.session.admin}));
app.get("/api/admin/bookings", requireAdmin,(req,res)=>{
  const {date,status}=req.query;
  let sql=`SELECT b.*,a.name AS reviewer FROM bookings b LEFT JOIN admins a ON a.id=b.reviewed_by WHERE 1=1`, args=[];
  if(date){sql+=" AND b.booking_date=?";args.push(date)}
  if(status && ["pending","confirmed","rejected"].includes(status)){sql+=" AND b.status=?";args.push(status)}
  sql+=" ORDER BY b.booking_date DESC,b.slot_index ASC";
  res.json({bookings:db.prepare(sql).all(...args)});
});
app.post("/api/admin/bookings/:id/status", requireAdmin,(req,res)=>{
  const id=Number(req.params.id), {status,note}=req.body||{};
  if(!Number.isInteger(id)||!["confirmed","rejected"].includes(status)) return res.status(400).json({error:"অনুরোধ সঠিক নয়"});
  const booking=db.prepare("SELECT * FROM bookings WHERE id=?").get(id);
  if(!booking) return res.status(404).json({error:"বুকিং পাওয়া যায়নি"});
  if(booking.status!=="pending") return res.status(409).json({error:"এই বুকিং আগে থেকেই পর্যালোচনা করা হয়েছে"});
  const update=db.transaction(()=>{
    db.prepare("UPDATE bookings SET status=?,admin_note=?,reviewed_by=?,reviewed_at=CURRENT_TIMESTAMP WHERE id=?")
      .run(status,String(note||"").slice(0,300),req.session.admin.id,id);
    audit(req.session.admin.id,status,id,note||"");
  });
  update(); res.json({ok:true});
});
app.get("/api/admin/summary", requireAdmin,(req,res)=>{
  const rows=db.prepare("SELECT status,COUNT(*) AS count,COALESCE(SUM(total_price),0) AS amount FROM bookings GROUP BY status").all();
  const admins=db.prepare("SELECT id,name,username,role,active FROM admins ORDER BY id").all();
  res.json({rows,admins});
});
app.get("/api/admin/audit", requireAdmin,(req,res)=>{
  res.json({logs:db.prepare(`SELECT l.*,a.name AS admin_name FROM audit_log l LEFT JOIN admins a ON a.id=l.admin_id ORDER BY l.id DESC LIMIT 100`).all()});
});
app.get("*",(req,res)=>res.sendFile(path.join(__dirname,"public","index.html")));
app.listen(PORT,()=>console.log(`ASIAN TURF booking server listening on ${PORT}`));
