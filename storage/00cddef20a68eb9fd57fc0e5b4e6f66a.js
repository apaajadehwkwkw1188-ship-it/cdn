
/*
╔══════════════════════════════════════════════╗
║             ZOVLYX MAIL SCRAPER             ║
║                  VERSION 5.0                ║
╠══════════════════════════════════════════════╣
║ Creator     : t.me/CsKodeNara2              ║
║ Description : Temporary Mail Metadata       ║
║               Scraper & Inbox Monitor       ║
║ Runtime     : Node.js 18+                   ║
║ Dependency  : Built-in Modules Only         ║
╚══════════════════════════════════════════════╝
*/

"use strict";

const fs = require("fs");
const crypto = require("crypto");
const readline = require("readline");

const BASE_URL = "https://zovlyx.fun";
const INTERVAL = 15000;
const TIMEOUT = 15000;

const CREATOR = "t.me/CsKodeNara2";
const VERSION = "5.0";

const EMAILS_FILE = "zovlyx_emails.json";

const DOMAINS = [
    "tolongin.my.id",
    "zovlyx.fun",
    "zovlyx.sbs",
    "bapaklo.my.id",
    "cuekin.my.id",
    "zovlyx.my.id",
    "zovlyx.biz.id",
    "zovlyx.web.id"
];

const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
});

let monitorRunning = false;

function ask(question) {
    return new Promise(resolve => {
        rl.question(question, answer => resolve(answer.trim()));
    });
}

function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

function randomUsername(length = 12) {
    const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
    let result = "";

    for (let i = 0; i < length; i++) {
        result += chars[crypto.randomInt(chars.length)];
    }

    return result;
}

function loadJSON(file, fallback = []) {
    try {
        if (!fs.existsSync(file)) return fallback;

        return JSON.parse(
            fs.readFileSync(file, "utf8")
        );
    } catch {
        console.log("[!] File JSON tidak bisa dibaca.");
        return fallback;
    }
}

function saveJSON(file, data) {
    const tempFile = file + ".tmp";

    fs.writeFileSync(
        tempFile,
        JSON.stringify(data, null, 4),
        "utf8"
    );

    fs.renameSync(tempFile, file);
}

function loadEmails() {
    const data = loadJSON(EMAILS_FILE, []);
    return Array.isArray(data) ? data : [];
}

function saveEmail(email) {
    const emails = loadEmails();

    if (!emails.includes(email)) {
        emails.push(email);
        saveJSON(EMAILS_FILE, emails);
    }
}

function historyFile(email) {
    const safe = Buffer
        .from(email)
        .toString("hex");

    return `history_${safe}.json`;
}

function loadHistory(email) {
    const data = loadJSON(historyFile(email), []);
    return Array.isArray(data) ? data : [];
}

function saveHistory(email, messages) {
    saveJSON(historyFile(email), messages);
}

function validEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

async function getMessages(email) {
    if (!validEmail(email)) {
        console.log("[!] Format email tidak valid.");
        return null;
    }

    const url =
        `${BASE_URL}/api/messages/` +
        encodeURIComponent(email).replace("%40", "@");

    try {
        const response = await fetch(url, {
            headers: {
                Accept: "application/json",
                "User-Agent": "ZovlyxScraper/5.0"
            },
            signal: AbortSignal.timeout(TIMEOUT)
        });

        if (!response.ok) {
            console.log(`[!] HTTP Error: ${response.status}`);
            return null;
        }

        const data = await response.json();

        if (!Array.isArray(data)) {
            console.log("[!] Format API tidak valid.");
            return null;
        }

        return data;

    } catch (error) {
        console.log("[!] Request gagal:", error.message);
        return null;
    }
}

function sanitizeMessage(msg) {
    return {
        id: msg.id ?? null,
        sender: msg.sender ?? null,
        recipient: msg.recipient ?? null,
        subject: msg.subject ?? null,
        created_at: msg.created_at ?? null
    };
}

function displayMessage(msg) {
    console.log("\n" + "─".repeat(45));
    console.log("ID      :", msg.id);
    console.log("From    :", msg.sender);
    console.log("To      :", msg.recipient);
    console.log("Subject :", msg.subject);
    console.log("Date    :", msg.created_at);
    console.log("─".repeat(45));
}

function displayResult(status, message) {
    console.log(JSON.stringify({
        status,
        creator: CREATOR,
        version: VERSION,
        message
    }, null, 4));
}

async function generateEmail() {
    const emails = loadEmails();

    console.log("\n[*] Membuat alamat email...");

    for (let attempt = 0; attempt < 10; attempt++) {
        const username = randomUsername();
        const domain = DOMAINS[
            crypto.randomInt(DOMAINS.length)
        ];

        const email = `${username}@${domain}`;

        if (emails.includes(email)) continue;

        console.log("[*] Memeriksa endpoint inbox...");

        const messages = await getMessages(email);

        if (messages === null) return null;

        saveEmail(email);

        console.log("\n" + "=".repeat(45));
        console.log("[+] EMAIL DIBUAT");
        console.log(email);
        console.log("=".repeat(45));

        console.log("[+] Disimpan ke daftar lokal.");
        console.log("[i] Pesan saat ini:", messages.length);
        console.log("[!] Pemeriksaan endpoint bukan jaminan alamat unik.");

        return email;
    }

    console.log("[!] Gagal membuat alamat.");
    return null;
}

async function showInbox(email) {
    console.log("\n[*] Scraping metadata inbox...");

    const messages = await getMessages(email);

    if (messages === null) return;

    if (!messages.length) {
        console.log("[i] Inbox kosong.");
        return;
    }

    messages.forEach(msg => {
        displayMessage(sanitizeMessage(msg));
    });

    console.log(`\n[+] Total pesan: ${messages.length}`);
}

async function searchMessage(email) {
    const messages = await getMessages(email);

    if (messages === null) return;

    const id = await ask("Masukkan ID pesan: ");

    const message = messages.find(
        msg => String(msg.id) === id
    );

    if (!message) {
        console.log("[!] Pesan tidak ditemukan.");
        return;
    }

    displayMessage(sanitizeMessage(message));
}

async function searchKeyword(email) {
    const messages = await getMessages(email);

    if (messages === null) return;

    const keyword = (
        await ask("Masukkan kata kunci: ")
    ).toLowerCase();

    const results = messages.filter(msg => {
        const text = [
            msg.sender,
            msg.subject,
            msg.id
        ].join(" ").toLowerCase();

        return text.includes(keyword);
    });

    console.log(`\n[+] Hasil ditemukan: ${results.length}`);

    results.forEach(msg => {
        displayMessage(sanitizeMessage(msg));
    });
}

async function watchInbox(email) {
    if (monitorRunning) {
        console.log("[!] Monitor sedang berjalan.");
        return;
    }

    monitorRunning = true;

    console.log("\n[*] ZOVLYX AUTO SCRAPER");
    console.log("[*] Email:", email);
    console.log("[*] Interval:", INTERVAL / 1000, "detik");
    console.log("[*] CTRL+C untuk berhenti.");

    let history = loadHistory(email);

    const initial = await getMessages(email);

    if (initial === null) {
        monitorRunning = false;
        return;
    }

    const knownIDs = new Set(
        history.map(msg => String(msg.id))
    );

    for (const msg of initial) {
        if (!knownIDs.has(String(msg.id))) {
            history.push(sanitizeMessage(msg));
            knownIDs.add(String(msg.id));
        }
    }

    saveHistory(email, history);

    console.log("[i] Pesan awal:", initial.length);
    console.log("[i] Riwayat:", history.length);
    console.log("\n[*] Menunggu pesan baru...");

    try {
        while (monitorRunning) {
            await sleep(INTERVAL);

            if (!monitorRunning) break;

            const messages = await getMessages(email);

            if (messages === null) continue;

            for (const msg of messages) {
                const id = String(msg.id);

                if (knownIDs.has(id)) continue;

                knownIDs.add(id);

                const safeMessage = sanitizeMessage(msg);
                history.push(safeMessage);

                saveHistory(email, history);

                console.log("\n[+] PESAN BARU!");
                displayMessage(safeMessage);
                console.log("[+] Riwayat diperbarui.");
            }

            process.stdout.write(".");
        }
    } finally {
        monitorRunning = false;
        saveHistory(email, history);
        console.log("\n[+] Monitor selesai.");
    }
}

async function chooseEmail() {
    const emails = loadEmails();

    if (!emails.length) {
        console.log("[!] Belum ada email tersimpan.");
        return null;
    }

    console.log("\n====== EMAIL TERSIMPAN ======");

    emails.forEach((email, index) => {
        console.log(`${index + 1}. ${email}`);
    });

    const choice = await ask("\nPilih nomor email: ");
    const index = Number(choice) - 1;

    if (!Number.isInteger(index) ||
        index < 0 ||
        index >= emails.length) {
        console.log("[!] Pilihan tidak valid.");
        return null;
    }

    return emails[index];
}

async function createAndMonitor() {
    const email = await generateEmail();

    if (!email) return;

    console.log("\n[*] Memulai auto monitor...");
    await watchInbox(email);
}

async function showHistory() {
    const email = await chooseEmail();
    if (!email) return;

    const history = loadHistory(email);

    console.log("\n====== RIWAYAT SCRAPER ======");
    console.log("Email :", email);
    console.log("Total :", history.length);

    history.forEach(msg => {
        displayMessage(msg);
    });
}

async function exportHistory() {
    const email = await chooseEmail();
    if (!email) return;

    const history = loadHistory(email);

    const format = (
        await ask("Format JSON/CSV: ")
    ).toLowerCase();

    if (format === "json") {
        const filename = `export_${Date.now()}.json`;

        saveJSON(filename, {
            email,
            total: history.length,
            messages: history
        });

        console.log("[+] JSON tersimpan:", filename);
        return;
    }

    if (format === "csv") {
        const headers = [
            "id",
            "sender",
            "recipient",
            "subject",
            "created_at"
        ];

        const escapeCSV = value =>
            `"${String(value ?? "").replace(/"/g, '""')}"`;

        const rows = history.map(msg =>
            headers.map(key => escapeCSV(msg[key])).join(",")
        );

        const csv = [
            headers.join(","),
            ...rows
        ].join("\n");

        const filename = `export_${Date.now()}.csv`;

        fs.writeFileSync(filename, csv);

        console.log("[+] CSV tersimpan:", filename);
        return;
    }

    console.log("[!] Format tidak dikenal.");
}

function banner() {
    console.log(`
╔══════════════════════════════════════════════╗
║             ZOVLYX MAIL SCRAPER             ║
║                  VERSION 5.0                ║
╠══════════════════════════════════════════════╣
║ Creator : ${CREATOR}
║ Description : Mail Metadata Scraper
║ Runtime : Node.js
╚══════════════════════════════════════════════╝
`);
}

async function main() {
    banner();

    while (true) {
        console.log(`
============== MAIN MENU ==============
1. Generate Email + Auto Monitor
2. Scrape Inbox
3. Monitor Saved Inbox
4. Search Message by ID
5. Search by Keyword
6. View Saved Emails
7. View History
8. Export JSON / CSV
9. Stop Monitor
0. Exit
=======================================
`);

        const choice = await ask("Select Menu: ");

        try {
            switch (choice) {
                case "1":
                    await createAndMonitor();
                    break;

                case "2": {
                    const email = await chooseEmail();
                    if (email) await showInbox(email);
                    break;
                }

                case "3": {
                    const email = await chooseEmail();
                    if (email) await watchInbox(email);
                    break;
                }

                case "4": {
                    const email = await chooseEmail();
                    if (email) await searchMessage(email);
                    break;
                }

                case "5": {
                    const email = await chooseEmail();
                    if (email) await searchKeyword(email);
                    break;
                }

                case "6":
                    loadEmails().forEach((email, i) => {
                        console.log(`${i + 1}. ${email}`);
                    });
                    break;

                case "7":
                    await showHistory();
                    break;

                case "8":
                    await exportHistory();
                    break;

                case "9":
                    monitorRunning = false;
                    console.log("[+] Monitor dihentikan.");
                    break;

                case "0":
                    monitorRunning = false;
                    console.log("\nProgram selesai.");
                    rl.close();
                    return;

                default:
                    console.log("[!] Menu tidak tersedia.");
            }
        } catch (error) {
            console.log("[!] Error:", error.message);
        }
    }
}

process.on("SIGINT", () => {
    monitorRunning = false;
    console.log("\n[*] Menghentikan scraper...");
    saveJSON(EMAILS_FILE, loadEmails());
    rl.close();
    process.exit(0);
});

main().catch(error => {
    console.error("[!] Fatal error:", error.message);
    rl.close();
    process.exit(1);
});
