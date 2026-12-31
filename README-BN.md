# ASIAN TURF — লাইভ বুকিং ওয়েবসাইট

এটি ডেমো নয়; Node.js সার্ভার, SQLite ডেটাবেজ, সার্ভার-সাইড বুকিং, চারটি পৃথক অ্যাডমিন লগইন এবং বুকিং অনুমোদনসহ deploy করার জন্য তৈরি প্রোডাকশন অ্যাপ্লিকেশন।

## বুকিং নিয়ম
- প্রতিটি স্লট ৯০ মিনিট।
- ০৬:০০–১৫:০০: ৬টি স্লট, প্রতিটি ৳১,০০০।
- ১৫:০০–১৮:০০: ২টি স্লট, প্রতিটি ৳১,৫০০।
- ১৮:০০–পরদিন ০৬:০০: ৮টি স্লট, প্রতিটি ৳২,০০০।
- বৃহস্পতিবার ও শুক্রবারে প্রতিটি স্লটে অতিরিক্ত ৳৫০০।
- বুকিং অনুরোধের সময় ৩০% অগ্রিম হিসাব।
- Pending এবং Confirmed স্লট অন্য গ্রাহকের কাছে unavailable দেখায়।
- সার্ভার ডেটাবেজে UNIQUE(date, slot_index) constraint দিয়ে একই স্লটের দ্বৈত বুকিং আটকায়।

## চালানোর আগে
1. Node.js 20 বা নতুন সংস্করণ ইনস্টল করুন।
2. এই ফোল্ডারে `.env.example` কপি করে `.env` নামে রাখুন।
3. `.env`-এ চারজনের নাম, আলাদা username, আলাদা শক্তিশালী password দিন। চারটি পাসওয়ার্ডই বদলাতে হবে।
4. `SESSION_SECRET`-এ অন্তত ৩২ অক্ষরের এলোমেলো secret দিন।
5. `npm install`
6. `npm start`
7. পাবলিক বুকিং: `http://localhost:3000`
8. অ্যাডমিন লগইন: `http://localhost:3000/admin.html`

## গুরুত্বপূর্ণ নিরাপত্তা ও লাইভ চালু
- `.env` কখনো কারও সঙ্গে শেয়ার করবেন না এবং Git-এ আপলোড করবেন না।
- HTTPS-সহ hosting ব্যবহার করুন; production-এ secure session cookie চালু থাকে।
- `data/` ফোল্ডারের SQLite database ও session database নিয়মিত backup করুন।
- প্রথমবার চালুর সময় চারটি অ্যাডমিন account তৈরি হয়। পরে `.env`-এর password বদলালেই পুরোনো account password বদলাবে না; password reset-এর জন্য নিরাপদ admin maintenance প্রয়োজন।
- চারজনের account এই মুহূর্তে placeholder username/password দিয়ে তৈরি নয়; deploy করার আগে আপনারা নিজস্ব credentials নির্ধারণ করবেন।
- bKash/Nagad Personal নম্বর ও TrxID নেওয়া হয়, কিন্তু স্বয়ংক্রিয় পেমেন্ট যাচাই নেই। অ্যাডমিনকে provider app/statement দেখে ম্যানুয়ালি যাচাই করতে হবে। স্বয়ংক্রিয় যাচাইয়ের জন্য অনুমোদিত merchant/API integration লাগবে।
- SMS পাঠানোর API এখনো সংযুক্ত নয়।
- এই প্যাকেজ নিজে থেকে public internet-এ প্রকাশিত নয়। একটি hosting/server এবং domain-এ deploy করতে হবে।

## অ্যাডমিন
চারটি account `.env` থেকে প্রথম startup-এ তৈরি হয়। তিনটি Partner role এবং চতুর্থটি Manager role। সবাই বুকিং তালিকা দেখতে, TrxID যাচাই করতে এবং Pending বুকিং confirm/reject করতে পারবেন। প্রত্যেক পরিবর্তনের audit log সংরক্ষিত হয়।


## Render-এ প্রকাশ করার সংক্ষিপ্ত ধাপ
এই প্যাকেজে `render.yaml` আছে। GitHub-এ পুরো project folder upload/push করে Render Dashboard → New → Blueprint থেকে GitHub repository connect করলে Render service, persistent disk ও environment variable setup-এর নির্দেশনা দেখাবে।
1. Render account খুলুন এবং GitHub connect করুন।
2. এই project-এর সব ফাইল GitHub repository-তে upload করুন।
3. Render-এ New → Blueprint নির্বাচন করে repository connect করুন।
4. Environment variable prompt-এ চারজনের জন্য চারটি আলাদা username ও শক্তিশালী password দিন। Password manager দিয়ে unique password তৈরি করুন; কাউকে chat-এ বা একে অপরকে শেয়ার করার দরকার নেই।
5. Blueprint-এ paid Starter web service এবং 1 GB persistent disk ব্যবহার হবে। SQLite database ও sessions `DATA_DIR`-এ থাকবে।
6. Deploy সফল হলে Render একটি `onrender.com` URL দেবে। সেটি দিয়ে সাইট ও `/admin.html` পরীক্ষা করুন।
7. পরে নিজস্ব domain কিনে Render → Settings → Custom Domains-এ যোগ করুন এবং domain registrar-এর DNS record Render-এর নির্দেশমতো বসান।

## গুরুত্বপূর্ণ
- এই project-এর SQLite database একক server instance-এর জন্য। একাধিক instance/replica চালাবেন না।
- Render Free web service-এ production booking database রাখবেন না: free filesystem ephemeral এবং service idle হলে sleep করতে পারে। SQLite-এর জন্য persistent disk-সহ paid service নির্বাচন করা হয়েছে।
- Admin usernames/passwords Render Environment settings-এ দিন; source code বা GitHub-এ password লিখবেন না।
- প্রথমবার database খালি থাকলে deploy-time-এ চারটি admin account seed হবে। চারটি environment variable-ই সঠিকভাবে পূরণ না থাকলে server চালু হবে না।
- ইতিমধ্যে database তৈরি হয়ে গেলে `.env` বা Render env variable-এ password বদলালে existing password স্বয়ংক্রিয়ভাবে বদলায় না।
- Live deploy-এর আগে bKash/Nagad TrxID যাচাই ম্যানুয়ালি করতে হবে। Merchant/API এবং SMS provider সংযুক্ত করা হয়নি।
