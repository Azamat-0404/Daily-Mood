import os
import sqlite3
import pathlib
from datetime import datetime, timezone
from typing import Optional
from contextlib import contextmanager

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
import httpx
from dotenv import load_dotenv

load_dotenv()

TELEGRAM_BOT_TOKEN = os.getenv("TELEGRAM_BOT_TOKEN", "")
TELEGRAM_CHAT_ID = os.getenv("TELEGRAM_CHAT_ID", "")
DB_PATH = os.getenv("DB_PATH", "mood.db")

MOODS = {"отлично", "хорошо", "нормально", "грустно", "тяжёлый день"}

app = FastAPI(title="Daily Mood")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@contextmanager
def db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    try:
        yield conn
        conn.commit()
    except:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db():
    with db() as conn:
        conn.executescript("""
        CREATE TABLE IF NOT EXISTS settings (
            id INTEGER PRIMARY KEY CHECK (id = 1),
            name TEXT DEFAULT '',
            theme TEXT DEFAULT 'light',
            telegram_enabled INTEGER DEFAULT 1,
            notifications_enabled INTEGER DEFAULT 1
        );
        INSERT OR IGNORE INTO settings (id) VALUES (1);

        CREATE TABLE IF NOT EXISTS moods (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            mood TEXT NOT NULL,
            note TEXT DEFAULT '',
            shared INTEGER DEFAULT 0,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS notebook_entries (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            title TEXT DEFAULT '',
            content TEXT NOT NULL,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS shared_messages (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            type TEXT NOT NULL,
            content TEXT NOT NULL,
            created_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_moods_date ON moods(created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_notebook_date ON notebook_entries(created_at DESC);
        """)


init_db()


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


# ============= MODELS =============
class SettingsIn(BaseModel):
    name: Optional[str] = None
    theme: Optional[str] = None
    telegram_enabled: Optional[bool] = None
    notifications_enabled: Optional[bool] = None


class MoodIn(BaseModel):
    mood: str
    note: str = Field(default="", max_length=500)
    shared: bool = False


class NotebookIn(BaseModel):
    title: str = Field(default="", max_length=100)
    content: str = Field(min_length=1, max_length=5000)


class SharedIn(BaseModel):
    type: str = "message"
    content: str = Field(min_length=1, max_length=2000)


# ============= TELEGRAM =============
async def send_telegram(text: str):
    if not TELEGRAM_BOT_TOKEN or not TELEGRAM_CHAT_ID:
        raise HTTPException(500, "Telegram не настроен на сервере (.env)")
    try:
        async with httpx.AsyncClient(timeout=10) as client:
            r = await client.post(
                f"https://api.telegram.org/bot{TELEGRAM_BOT_TOKEN}/sendMessage",
                json={"chat_id": TELEGRAM_CHAT_ID, "text": text, "parse_mode": "HTML"},
            )
            data = r.json()
            if not data.get("ok"):
                raise HTTPException(502, f"Telegram: {data.get('description', 'error')}")
    except httpx.RequestError as e:
        raise HTTPException(502, f"Нет связи с Telegram: {e}")


# ============= SETTINGS =============
@app.get("/api/settings")
def get_settings():
    with db() as conn:
        row = conn.execute("SELECT * FROM settings WHERE id = 1").fetchone()
    return {
        "name": row["name"],
        "theme": row["theme"],
        "telegram_enabled": bool(row["telegram_enabled"]),
        "notifications_enabled": bool(row["notifications_enabled"]),
    }


@app.put("/api/settings")
def update_settings(data: SettingsIn):
    fields, params = [], []
    if data.name is not None:
        fields.append("name = ?"); params.append(data.name.strip()[:50])
    if data.theme in ("light", "dark"):
        fields.append("theme = ?"); params.append(data.theme)
    if data.telegram_enabled is not None:
        fields.append("telegram_enabled = ?"); params.append(1 if data.telegram_enabled else 0)
    if data.notifications_enabled is not None:
        fields.append("notifications_enabled = ?"); params.append(1 if data.notifications_enabled else 0)
    if fields:
        with db() as conn:
            conn.execute(f"UPDATE settings SET {', '.join(fields)} WHERE id = 1", params)
    return {"ok": True}


# ============= MOODS =============
@app.post("/api/moods")
async def create_mood(data: MoodIn):
    if data.mood not in MOODS:
        raise HTTPException(400, "Некорректное настроение")

    with db() as conn:
        cur = conn.execute(
            "INSERT INTO moods (mood, note, shared, created_at) VALUES (?, ?, ?, ?)",
            (data.mood, data.note.strip(), 1 if data.shared else 0, now_iso()),
        )
        mood_id = cur.lastrowid

    if data.shared:
        text = (
            f"Daily Mood 💜\n"
            f"Сегодняшнее настроение: <b>{data.mood}</b>.\n"
            + (f"Заметка: {data.note}\n" if data.note.strip() else "")
            + "Она решила поделиться этим с тобой."
        )
        try:
            await send_telegram(text)
        except HTTPException as e:
            raise HTTPException(502, f"Сохранено, но не отправлено: {e.detail}")
        with db() as conn:
            conn.execute(
                "INSERT INTO shared_messages (type, content, created_at) VALUES (?, ?, ?)",
                ("mood",
                 f"{data.mood}" + (f" — {data.note.strip()}" if data.note.strip() else ""),
                 now_iso()),
            )
    return {"id": mood_id}


@app.get("/api/moods")
def list_moods(from_: Optional[str] = None, to: Optional[str] = None):
    where, params = [], []
    if from_:
        where.append("created_at >= ?"); params.append(from_)
    if to:
        where.append("created_at <= ?"); params.append(to)
    q = "SELECT * FROM moods"
    if where:
        q += " WHERE " + " AND ".join(where)
    q += " ORDER BY created_at DESC"
    with db() as conn:
        rows = conn.execute(q, params).fetchall()
    return [dict(r) for r in rows]


@app.put("/api/moods/{mood_id}")
def update_mood(mood_id: int, data: MoodIn):
    if data.mood not in MOODS:
        raise HTTPException(400, "Некорректное настроение")
    with db() as conn:
        cur = conn.execute(
            "UPDATE moods SET mood = ?, note = ?, shared = ? WHERE id = ?",
            (data.mood, data.note.strip(), 1 if data.shared else 0, mood_id),
        )
        if cur.rowcount == 0:
            raise HTTPException(404, "Не найдено")
    return {"ok": True}


@app.delete("/api/moods/{mood_id}")
def delete_mood(mood_id: int):
    with db() as conn:
        conn.execute("DELETE FROM moods WHERE id = ?", (mood_id,))
    return {"ok": True}


# ============= NOTEBOOK =============
@app.get("/api/notebook")
def list_notebook():
    with db() as conn:
        rows = conn.execute(
            "SELECT * FROM notebook_entries ORDER BY created_at DESC"
        ).fetchall()
    return [dict(r) for r in rows]


@app.post("/api/notebook")
def create_notebook(data: NotebookIn):
    now = now_iso()
    with db() as conn:
        cur = conn.execute(
            "INSERT INTO notebook_entries (title, content, created_at, updated_at) VALUES (?, ?, ?, ?)",
            (data.title.strip(), data.content.strip(), now, now),
        )
        return {"id": cur.lastrowid}


@app.put("/api/notebook/{entry_id}")
def update_notebook(entry_id: int, data: NotebookIn):
    with db() as conn:
        cur = conn.execute(
            "UPDATE notebook_entries SET title = ?, content = ?, updated_at = ? WHERE id = ?",
            (data.title.strip(), data.content.strip(), now_iso(), entry_id),
        )
        if cur.rowcount == 0:
            raise HTTPException(404, "Не найдено")
    return {"ok": True}


@app.delete("/api/notebook/{entry_id}")
def delete_notebook(entry_id: int):
    with db() as conn:
        conn.execute("DELETE FROM notebook_entries WHERE id = ?", (entry_id,))
    return {"ok": True}


# ============= SHARED =============
@app.get("/api/shared")
def list_shared():
    with db() as conn:
        rows = conn.execute(
            "SELECT * FROM shared_messages ORDER BY created_at DESC LIMIT 50"
        ).fetchall()
    return [dict(r) for r in rows]


@app.post("/api/shared")
async def create_shared(data: SharedIn):
    with db() as conn:
        row = conn.execute("SELECT telegram_enabled FROM settings WHERE id = 1").fetchone()
    if not row or not row["telegram_enabled"]:
        raise HTTPException(400, "Telegram отвязан в настройках")
    await send_telegram(f"Daily Mood 💌\nНовое сообщение:\n{data.content}")
    with db() as conn:
        conn.execute(
            "INSERT INTO shared_messages (type, content, created_at) VALUES (?, ?, ?)",
            (data.type, data.content, now_iso()),
        )
    return {"ok": True}


# ============= WIPE =============
@app.delete("/api/account")
def wipe_data():
    with db() as conn:
        conn.executescript("""
        DELETE FROM moods;
        DELETE FROM notebook_entries;
        DELETE FROM shared_messages;
        UPDATE settings SET name = '', theme = 'light',
                            telegram_enabled = 1, notifications_enabled = 1
        WHERE id = 1;
        """)
    return {"ok": True}


# ============= FRONTEND =============
FRONTEND_DIR = pathlib.Path(__file__).parent.parent / "frontend"

if FRONTEND_DIR.exists():
    @app.get("/{full_path:path}")
    def spa(full_path: str):
        if full_path.startswith("api/"):
            raise HTTPException(404)
        target = FRONTEND_DIR / full_path
        if full_path and target.is_file():
            return FileResponse(target)
        return FileResponse(FRONTEND_DIR / "index.html")

    app.mount("/static", StaticFiles(directory=str(FRONTEND_DIR)), name="static")


if __name__ == "__main__":
    import uvicorn
    init_db()
    print("🚀 Daily Mood: http://localhost:8000")
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)