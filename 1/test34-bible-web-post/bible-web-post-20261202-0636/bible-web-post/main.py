"""
bible-web-post backend
FastAPI + PostgreSQL + password hashing (bcrypt)

Run:
  pip install fastapi uvicorn psycopg2-binary passlib[bcrypt] python-jose[cryptography] python-multipart
  uvicorn main:app --reload --port 8000
"""

from datetime import datetime, timedelta
from typing import Optional

import psycopg2
from psycopg2.extras import RealDictCursor
from fastapi import FastAPI, Depends, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import OAuth2PasswordBearer, OAuth2PasswordRequestForm
from jose import JWTError, jwt
from passlib.context import CryptContext
from pydantic import BaseModel

# ---------- config ----------
SECRET_KEY = "change-me-to-a-long-random-string"  # replace in production
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 60 * 24 * 7  # 7 days

DB_CONFIG = {
    "dbname": "bibleweb",
    "user": "bibleuser",
    "password": "your-strong-password",  # replace
    "host": "localhost",
    "port": 5432,
}

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="token")

app = FastAPI(title="bible-web-post")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ---------- helpers ----------
def get_db():
    conn = psycopg2.connect(**DB_CONFIG)
    try:
        yield conn
    finally:
        conn.close()

def verify_password(plain: str, hashed: str) -> bool:
    return pwd_context.verify(plain, hashed)

def hash_password(password: str) -> str:
    return pwd_context.hash(password)

def create_access_token(data: dict, expires_delta: Optional[timedelta] = None):
    to_encode = data.copy()
    expire = datetime.utcnow() + (expires_delta or timedelta(minutes=15))
    to_encode.update({"exp": expire})
    return jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)

def get_user_by_username(db, username: str):
    with db.cursor(cursor_factory=RealDictCursor) as cur:
        cur.execute("SELECT * FROM users WHERE username = %s", (username,))
        return cur.fetchone()

def get_current_user(token: str = Depends(oauth2_scheme), db=Depends(get_db)):
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        username: str = payload.get("sub")
        if username is None:
            raise credentials_exception
    except JWTError:
        raise credentials_exception
    user = get_user_by_username(db, username)
    if user is None:
        raise credentials_exception
    return user

# ---------- models ----------
class UserCreate(BaseModel):
    username: str
    password: str

class NoteIn(BaseModel):
    book: str
    chapter: int
    verse: str
    liked: bool = False
    unliked: bool = False
    notes: list = []
    ref: Optional[str] = None

# ---------- auth endpoints ----------
@app.post("/register")
def register(user: UserCreate, db=Depends(get_db)):
    if get_user_by_username(db, user.username):
        raise HTTPException(status_code=400, detail="Username already registered")
    hashed = hash_password(user.password)
    with db.cursor() as cur:
        cur.execute(
            "INSERT INTO users (username, password_hash) VALUES (%s, %s) RETURNING id",
            (user.username, hashed),
        )
        user_id = cur.fetchone()[0]
        db.commit()
    return {"id": user_id, "username": user.username}

@app.post("/token")
def login(form_data: OAuth2PasswordRequestForm = Depends(), db=Depends(get_db)):
    user = get_user_by_username(db, form_data.username)
    if not user or not verify_password(form_data.password, user["password_hash"]):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect username or password",
            headers={"WWW-Authenticate": "Bearer"},
        )
    access_token = create_access_token(
        data={"sub": user["username"]},
        expires_delta=timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES),
    )
    return {"access_token": access_token, "token_type": "bearer", "user_id": user["id"]}

@app.get("/me")
def read_me(current_user=Depends(get_current_user)):
    return {"id": current_user["id"], "username": current_user["username"]}

# ---------- notes endpoints ----------
@app.get("/api/notes")
def get_notes(current_user=Depends(get_current_user), db=Depends(get_db)):
    with db.cursor(cursor_factory=RealDictCursor) as cur:
        cur.execute("""
            SELECT book, chapter, verse, liked, unliked, notes, ref,
                   EXTRACT(EPOCH FROM updated_at) * 1000 AS ts
            FROM user_notes
            WHERE user_id = %s
        """, (current_user["id"],))
        return cur.fetchall()

@app.post("/api/notes")
def upsert_note(note: NoteIn, current_user=Depends(get_current_user), db=Depends(get_db)):
    with db.cursor() as cur:
        cur.execute("""
            INSERT INTO user_notes
                (user_id, book, chapter, verse, liked, unliked, notes, ref, updated_at)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, now())
            ON CONFLICT (user_id, book, chapter, verse)
            DO UPDATE SET
                liked = EXCLUDED.liked,
                unliked = EXCLUDED.unliked,
                notes = EXCLUDED.notes,
                ref = EXCLUDED.ref,
                updated_at = now()
        """, (
            current_user["id"],
            note.book,
            note.chapter,
            note.verse,
            note.liked,
            note.unliked,
            psycopg2.extras.Json(note.notes),
            note.ref,
        ))
        db.commit()
    return {"ok": True}

@app.delete("/api/notes/{book}/{chapter}/{verse}")
def delete_note(book: str, chapter: int, verse: str,
                current_user=Depends(get_current_user), db=Depends(get_db)):
    with db.cursor() as cur:
        cur.execute("""
            DELETE FROM user_notes
            WHERE user_id = %s AND book = %s AND chapter = %s AND verse = %s
        """, (current_user["id"], book, chapter, verse))
        db.commit()
    return {"ok": True}
