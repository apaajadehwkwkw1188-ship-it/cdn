"""Bot Telegram + server key RuangKedua. Tanpa library tambahan.
Config: BOT_TOKEN, ADMIN_ID, MOOWPAY_API_KEY, PORT (default SERVER_PORT/8080)"""
import json, os, secrets, shutil, sqlite3, threading, time, urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

if os.path.exists("config.json"):
    with open("config.json") as f: os.environ.update({k: str(v) for k, v in json.load(f).items()})
TOKEN, ADMIN = os.environ.get("BOT_TOKEN", ""), int(os.environ.get("ADMIN_ID", "0"))
PAY_KEY, PORT = os.environ.get("MOOWPAY_API_KEY", ""), int(os.environ.get("PORT") or os.environ.get("SERVER_PORT") or "25602")
HARGA_PER_HARI, MAKS_HARI = 3000, 365
tunggu_hari = set()  # user yang sedang mengetik jumlah hari

def rupiah(n): return f"Rp{n:,}".replace(",", ".")
db = sqlite3.connect(os.environ.get("DB", "data.db"), check_same_thread=False)
lock = threading.Lock()
db.executescript("""CREATE TABLE IF NOT EXISTS keys(key TEXT PRIMARY KEY,user INT,days INT,device TEXT,expires INT,blocked INT DEFAULT 0);
CREATE TABLE IF NOT EXISTS orders(id INTEGER PRIMARY KEY,user INT,paket TEXT,status TEXT DEFAULT 'baru');""")

def q(sql, *a):
    with lock, db:
        c = db.execute(sql, a)
        return c.fetchall() if c.description else c

try: db.execute("ALTER TABLE orders ADD COLUMN txid TEXT"); db.execute("ALTER TABLE orders ADD COLUMN url TEXT")
except sqlite3.OperationalError: pass

def moow(path, **body):
    req = urllib.request.Request("https://api.moowpay.web.id/api/" + path, json.dumps(body).encode(),
        {"Authorization": "Bearer " + PAY_KEY, "Content-Type": "application/json",
         "Accept": "application/json", "User-Agent": "RuangKedua/1.0"})
    r = json.load(urllib.request.urlopen(req, timeout=20))
    if not r.get("success"): raise RuntimeError(r.get("message"))
    return r

def beli(uid, chat, hari):
    lama = q("SELECT url FROM orders WHERE user=? AND status='baru' AND txid IS NOT NULL", uid)
    if lama: return kirim(chat, "Masih ada tagihan aktif. Bayar atau tunggu kedaluwarsa:\n" + lama[0][0])
    try: d = moow("create-qris", amount=hari * HARGA_PER_HARI, platform="qris")["data"]
    except Exception as e:
        print("moowpay:", type(e).__name__)
        return kirim(chat, "Pembayaran sedang gangguan. Coba lagi nanti.")
    q("INSERT INTO orders(user,paket,txid,url) VALUES(?,?,?,?)", uid, str(hari), d["transaction_id"], d["qr_url"])
    teks = f"Bayar tepat Rp{d['total']}. Berlaku 15 menit.\n{d['qr_url']}\nKey dikirim otomatis setelah lunas."
    try: tg("sendPhoto", chat_id=chat, photo=d["qr_image"], caption=teks)
    except Exception: kirim(chat, teks)

def cek_bayar():
    for oid, user, paket, txid in q("SELECT id,user,paket,txid FROM orders WHERE status='baru' AND txid IS NOT NULL"):
        try:
            status = moow("status", transaction_id=txid).get("status")
            if status == "sukses":
                # hanya yang berhasil mengubah status yang membuat key (anti dobel)
                if q("UPDATE orders SET status='lunas' WHERE id=? AND status='baru'", oid).rowcount:
                    key = buat_key(user, int(paket.lstrip("p")))
                    kirim(user, "Pembayaran diterima. Key kamu:\n" + key)
                    kirim(ADMIN, f"Pesanan #{oid} lunas.")
            elif status in ("expired", "cancelled"):
                q("UPDATE orders SET status=? WHERE id=?", status, oid)
                kirim(user, "Tagihan kedaluwarsa. Silakan beli lagi.")
        except Exception as e:
            print("cek:", type(e).__name__)
        time.sleep(1)

def pantau():
    while True:
        cek_bayar(); time.sleep(8)

def buat_key(user, days):
    k = "RK-" + "-".join(secrets.token_hex(2).upper() for _ in range(4))
    q("INSERT INTO keys(key,user,days) VALUES(?,?,?)", k, user, days)
    return k

def aktivasi(key, device):
    row = q("SELECT days,device,expires,blocked FROM keys WHERE key=?", key)
    if not row or not device: return {"ok": False, "msg": "Key tidak ditemukan."}
    days, dev, exp, blocked = row[0]
    if blocked: return {"ok": False, "msg": "Key diblokir."}
    if dev and dev != device: return {"ok": False, "msg": "Key sudah dipakai di HP lain."}
    if not dev:
        exp = int(time.time()) + days * 86400
        q("UPDATE keys SET device=?,expires=? WHERE key=? AND device IS NULL", device, exp, key)
        return aktivasi(key, device)
    if exp < time.time(): return {"ok": False, "msg": "Masa aktif sudah habis."}
    return {"ok": True, "expires": exp}

class Api(BaseHTTPRequestHandler):
    def do_POST(self):
        try:
            d = json.loads(self.rfile.read(min(int(self.headers["Content-Length"]), 1000)))
            r = aktivasi(str(d["key"]).strip().upper(), str(d["device"]))
        except Exception:
            r = {"ok": False, "msg": "Permintaan salah."}
        self.send_response(200); self.send_header("Content-Type", "application/json"); self.end_headers()
        self.wfile.write(json.dumps(r).encode())

def tg(method, **p):
    req = urllib.request.Request(f"https://api.telegram.org/bot{TOKEN}/{method}",
        json.dumps(p).encode(), {"Content-Type": "application/json"})
    return json.load(urllib.request.urlopen(req, timeout=60))["result"]

def kirim(chat, text, tombol=None):
    p = {"chat_id": chat, "text": text}
    if tombol: p["reply_markup"] = {"inline_keyboard": [[{"text": t, "callback_data": d}] for t, d in tombol]}
    tg("sendMessage", **p)

MENU = [("Beli key", "beli"), ("Key saya", "saya")]

def tombol(uid, chat, d):
    tunggu_hari.discard(uid)
    if d == "beli":
        kirim(chat, f"{rupiah(HARGA_PER_HARI)} per hari. Pilih lama aktif:",
              [(f"{h} hari · {rupiah(h * HARGA_PER_HARI)}", f"hari:{h}") for h in (1, 7, 30)] + [("Custom", "custom")])
    elif d == "custom":
        tunggu_hari.add(uid); kirim(chat, f"Mau berapa hari? Ketik angka 1 sampai {MAKS_HARI}.")
    elif d == "saya":
        rows = q("SELECT key,expires,blocked FROM keys WHERE user=? ORDER BY rowid DESC LIMIT 10", uid)
        kirim(chat, "\n".join(f"{k}: " + ("diblokir" if b else "belum dipakai" if not e else
              "sampai " + time.strftime("%d-%m-%Y %H:%M", time.localtime(e))) for k, e, b in rows) or "Belum ada key.")
    elif d in ("hari:1", "hari:7", "hari:30"): beli(uid, chat, int(d[5:]))

def pesan(uid, chat, t):
    a = t.split()
    if uid in tunggu_hari and not t.startswith("/"):
        if t.isascii() and t.isdigit() and 1 <= int(t) <= MAKS_HARI:
            tunggu_hari.discard(uid); return beli(uid, chat, int(t))
        return kirim(chat, f"Ketik angka 1 sampai {MAKS_HARI}, atau /start untuk batal.")
    tunggu_hari.discard(uid)
    if uid == ADMIN and len(a) == 2 and a[0] == "/buat": kirim(chat, buat_key(uid, int(a[1])))
    elif uid == ADMIN and len(a) == 2 and a[0] == "/blokir":
        q("UPDATE keys SET blocked=1 WHERE key=?", a[1]); kirim(chat, "Diblokir.")
    elif uid == ADMIN and len(a) == 2 and a[0] == "/reset":
        q("UPDATE keys SET device=NULL,expires=NULL WHERE key=?", a[1]); kirim(chat, "HP direset.")
    else: kirim(chat, "RuangKedua\nWhatsApp Business kedua di ruang terpisah.", MENU)

def main():
    server = ThreadingHTTPServer((os.environ.get("HOST", "0.0.0.0"), PORT), Api)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    threading.Thread(target=pantau, daemon=True).start()
    offset = 0
    while True:
        try:
            for u in tg("getUpdates", offset=offset, timeout=50):
                offset = u["update_id"] + 1
                try:
                    if c := u.get("callback_query"):
                        tg("answerCallbackQuery", callback_query_id=c["id"])
                        tombol(c["from"]["id"], c["message"]["chat"]["id"], c["data"])
                    elif (m := u.get("message")) and m["chat"]["type"] == "private":
                        pesan(m["from"]["id"], m["chat"]["id"], m.get("text", ""))
                except Exception as e: print("gagal:", type(e).__name__)
        except Exception as e:
            print("koneksi:", type(e).__name__); time.sleep(5)

if __name__ == "__main__": main()
