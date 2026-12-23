"""BreastCare AI - API FastAPI : modèle .pkl + MySQL + authentification."""
import hashlib, io, json, os, re, secrets
from datetime import datetime
from pathlib import Path
from typing import List, Optional

import joblib, pandas as pd, pymysql
from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

BASE = Path(__file__).resolve().parent
MODEL_PATH = BASE / "models" / "breast_cancer_model.pkl"
FRONT = BASE.parent / "frontend"
FEATURES = ["Clump Thickness", "Uniformity of Cell Size", "Uniformity of Cell Shape", "Marginal Adhesion",
            "Single Epithelial Cell Size", "Bare Nuclei", "Bland Chromatin", "Normal Nucleoli", "Mitoses"]

# Connexion MySQL (XAMPP : utilisateur root sans mot de passe par défaut). Modifiable par variables d'environnement.
CFG = dict(host=os.getenv("BC_DB_HOST", "127.0.0.1"), port=int(os.getenv("BC_DB_PORT", "3306")),
           user=os.getenv("BC_DB_USER", "root"), password=os.getenv("BC_DB_PASSWORD", ""), charset="utf8mb4")
DB_NAME = os.getenv("BC_DB_NAME", "breastcare")
if os.getenv("BC_DB_SSL") == "1":
    CFG.update(ssl_ca="/etc/ssl/certs/ca-certificates.crt",
               ssl_verify_cert=True, ssl_verify_identity=True)

app = FastAPI(title="BreastCare AI")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])
model = joblib.load(MODEL_PATH) if MODEL_PATH.exists() else None


def sql(query, args=(), fetch=None):
    """Exécute une requête. fetch='one'|'all' renvoie les lignes ; sinon renvoie l'id inséré (INSERT) ou le nombre de lignes."""
    c = pymysql.connect(**CFG, database=DB_NAME, cursorclass=pymysql.cursors.DictCursor, autocommit=True)
    try:
        with c.cursor() as cur:
            n = cur.execute(query, args)
            if fetch == "one":
                return cur.fetchone()
            if fetch == "all":
                return cur.fetchall()
            return cur.lastrowid if query.lstrip().upper().startswith("INSERT") else n
    finally:
        c.close()


def init_db():
    try:
        c = pymysql.connect(**CFG)
        c.cursor().execute(f"CREATE DATABASE IF NOT EXISTS `{DB_NAME}` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci")
        c.close()
    except pymysql.err.OperationalError as e:
        raise SystemExit("Unable to connect to MySQL: start MySQL in XAMPP "
                         "(and check BC_DB_USER / BC_DB_PASSWORD). Details: " + str(e))
    sql("""CREATE TABLE IF NOT EXISTS users(id INT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(120) NOT NULL,
        email VARCHAR(190) NOT NULL UNIQUE, pwd VARCHAR(255) NOT NULL, notif TINYINT DEFAULT 1,
        theme VARCHAR(10) DEFAULT 'light', demo TINYINT DEFAULT 0, created VARCHAR(25))""")
    sql("""CREATE TABLE IF NOT EXISTS sessions(token VARCHAR(64) PRIMARY KEY, user_id INT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE)""")
    sql("""CREATE TABLE IF NOT EXISTS analyses(id INT AUTO_INCREMENT PRIMARY KEY, user_id INT NOT NULL, created VARCHAR(25),
        inputs TEXT, proba DOUBLE, label VARCHAR(20), confidence DOUBLE, code VARCHAR(40), patient VARCHAR(120),
        UNIQUE KEY uq_user_code (user_id, code), FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE)""")
    if not sql("SHOW COLUMNS FROM analyses LIKE 'code'", fetch="one"):  # migration des anciennes bases
        sql("ALTER TABLE analyses ADD COLUMN code VARCHAR(40) NULL, ADD UNIQUE KEY uq_user_code (user_id, code)")
    if not sql("SHOW COLUMNS FROM analyses LIKE 'patient'", fetch="one"):
        sql("ALTER TABLE analyses ADD COLUMN patient VARCHAR(120) NULL")


init_db()


def hash_pwd(p, salt=None):
    salt = salt or secrets.token_bytes(16)
    return salt.hex() + ":" + hashlib.pbkdf2_hmac("sha256", p.encode(), salt, 200_000).hex()


def check_pwd(p, stored):
    return secrets.compare_digest(hash_pwd(p, bytes.fromhex(stored.split(":")[0])), stored)


def now():
    return datetime.now().isoformat(timespec="seconds")


def new_session(uid):
    t = secrets.token_urlsafe(32)
    sql("INSERT INTO sessions(token,user_id) VALUES(%s,%s)", (t, uid))
    return t


def current_user(authorization: str = Header(default="")):
    tok = authorization.removeprefix("Bearer ").strip()
    r = sql("SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=%s", (tok,), "one")
    if not r:
        raise HTTPException(401, "Session expired: please log in again.")
    return r


def pub(u):
    return {k: u[k] for k in ("name", "email", "notif", "theme", "demo", "created")} | {"notif": bool(u["notif"]), "demo": bool(u["demo"])}


def classify(p):
    return "Bénin" if p <= 0.3 else "Suspect" if p >= 0.7 else "Indéterminé"


def check_rows(rows):
    if not 1 <= len(rows) <= 100:
        raise HTTPException(422, "Between 1 and 100 rows are expected.")
    for n, r in enumerate(rows, 1):
        if len(r) != 9:
            raise HTTPException(422, f"Row {n}: 9 values expected.")
        for i, v in enumerate(r):
            if v is None and i == 5:
                continue
            if v is None or not 1 <= v <= 10:
                raise HTTPException(422, f"Row {n}: '{FEATURES[i]}' must be an integer between 1 and 10.")


def run(rows):
    if model is None:
        raise HTTPException(503, f"Model not found: place the .pkl file in {MODEL_PATH}")
    check_rows(rows)
    pm = model.predict_proba(pd.DataFrame(rows, columns=FEATURES).astype(float))[:, 1]
    return [{"proba": float(p), "label": classify(p), "confidence": float(max(p, 1 - p))} for p in pm]


def out(r):
    return {"id": r["id"], "code": r.get("code") or f"BC-MO{1000 + r['id']}", "patient": r.get("patient") or "", "created": r["created"], "values": json.loads(r["inputs"]),
            "proba": r["proba"], "label": r["label"], "confidence": r["confidence"]}


class Reg(BaseModel): name: str; email: str; password: str
class Log(BaseModel): email: str; password: str
class Prof(BaseModel): name: str; email: str; notif: bool; theme: str
class Pwd(BaseModel): current: str; new: str
class Rows(BaseModel): rows: List[List[Optional[int]]]
class SaveReq(BaseModel): rows: List[List[Optional[int]]]; patients: List[str]; dates: Optional[List[Optional[str]]] = None


def valid_email(e):
    return "@" in e and "." in e.split("@")[-1] and " " not in e


@app.get("/health")
def health():
    return {"model_loaded": model is not None, "model_path": str(MODEL_PATH)}


@app.post("/api/register")
def register(b: Reg):
    email = b.email.strip().lower()
    if not b.name.strip() or not valid_email(email):
        raise HTTPException(422, "Invalid name or email address.")
    if len(b.password) < 12:
        raise HTTPException(422, "The password must contain at least 12 characters.")
    try:
        uid = sql("INSERT INTO users(name,email,pwd,created) VALUES(%s,%s,%s,%s)", (b.name.strip(), email, hash_pwd(b.password), now()))
    except pymysql.err.IntegrityError:
        raise HTTPException(409, "An account already exists with this email address.")
    return {"token": new_session(uid)}


@app.post("/api/login")
def login(b: Log):
    u = sql("SELECT * FROM users WHERE email=%s AND demo=0", (b.email.strip().lower(),), "one")
    if not u or not check_pwd(b.password, u["pwd"]):
        raise HTTPException(401, "Incorrect email address or password.")
    return {"token": new_session(u["id"])}


@app.post("/api/demo")
def demo():
    u = sql("SELECT id FROM users WHERE demo=1", fetch="one")
    if not u:
        uid = sql("INSERT INTO users(name,email,pwd,demo,created) VALUES(%s,%s,%s,1,%s)",
                  ("Camille Martin", "demo@breastcare.ai", hash_pwd(secrets.token_hex(16)), now()))
    else:
        uid = u["id"]
        sql("DELETE FROM analyses WHERE user_id=%s", (uid,))  # modifications temporaires
        sql("DELETE FROM sessions WHERE user_id=%s", (uid,))
    return {"token": new_session(uid)}


@app.post("/api/logout")
def logout(authorization: str = Header(default=""), u=Depends(current_user)):
    sql("DELETE FROM sessions WHERE token=%s", (authorization.removeprefix("Bearer ").strip(),))
    return {"ok": True}


@app.get("/api/me")
def me(u=Depends(current_user)):
    return pub(u)


@app.put("/api/me")
def update_me(b: Prof, u=Depends(current_user)):
    email = b.email.strip().lower()
    if not b.name.strip() or not valid_email(email) or b.theme not in ("light", "dark"):
        raise HTTPException(422, "Invalid information.")
    try:
        sql("UPDATE users SET name=%s,email=%s,notif=%s,theme=%s WHERE id=%s", (b.name.strip(), email, int(b.notif), b.theme, u["id"]))
        u = sql("SELECT * FROM users WHERE id=%s", (u["id"],), "one")
    except pymysql.err.IntegrityError:
        raise HTTPException(409, "This email address is already in use.")
    return pub(u)


@app.put("/api/password")
def change_pwd(b: Pwd, u=Depends(current_user)):
    if u["demo"]:
        raise HTTPException(403, "Not available with the demo account.")
    if not check_pwd(b.current, u["pwd"]):
        raise HTTPException(401, "Current password is incorrect.")
    if len(b.new) < 12:
        raise HTTPException(422, "The new password must contain at least 12 characters.")
    sql("UPDATE users SET pwd=%s WHERE id=%s", (hash_pwd(b.new), u["id"]))
    return {"ok": True}


@app.post("/api/predict-batch")
def predict_batch(b: Rows, u=Depends(current_user)):
    return {"results": run(b.rows)}


def parse_date(d):
    """Date d'analyse facultative (AAAA-MM-JJ ou AAAA-MM-JJTHH:MM). Vide = maintenant ; sans heure = heure de l'import."""
    if d is None or not str(d).strip():
        return now()
    s = str(d).strip().replace(" ", "T")
    try:
        t = datetime.fromisoformat(s)
    except ValueError:
        raise HTTPException(422, f"Invalid date '{d}': use YYYY-MM-DD.")
    t = t.replace(tzinfo=None)
    if len(s) <= 10:
        t = datetime.combine(t.date(), datetime.now().time())
    if t > datetime.now():
        raise HTTPException(422, f"The date '{d}' is in the future.")
    return t.isoformat(timespec="seconds")


CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"  # sans caractères ambigus (0/O, 1/I/L)


def gen_code(used):
    """Génère un Analysis ID aléatoire, unique pour l'utilisateur (used = codes déjà pris)."""
    for _ in range(50):
        code = "BC-" + "".join(secrets.choice(CODE_CHARS) for _ in range(6))
        if code not in used:
            used.add(code)
            return code
    raise HTTPException(500, "Could not generate a unique Analysis ID.")


@app.post("/api/analyses")
def save(b: SaveReq, u=Depends(current_user)):
    res = run(b.rows)
    names = [" ".join(x.split()) for x in b.patients]
    if len(names) != len(b.rows):
        raise HTTPException(422, "One patient name is required per row.")
    for x in names:
        if not 1 <= len(x) <= 120 or not re.search(r"[^\W\d_]", x):
            raise HTTPException(422, "Enter the patient's first and last name (letters, 120 characters maximum).")
    stamps = [parse_date(b.dates[i] if b.dates and i < len(b.dates) else None) for i in range(len(b.rows))]
    # Une seule transaction : toutes les analyses sont enregistrées, ou aucune.
    c = pymysql.connect(**CFG, database=DB_NAME, cursorclass=pymysql.cursors.DictCursor, autocommit=False)
    try:
        with c.cursor() as cur:
            cur.execute("SELECT code FROM analyses WHERE user_id=%s", (u["id"],))
            used = {r["code"] for r in cur.fetchall() if r["code"]}
            ids = []
            for row, r, name, stamp in zip(b.rows, res, names, stamps):
                cur.execute("INSERT INTO analyses(user_id,created,inputs,proba,label,confidence,code,patient) VALUES(%s,%s,%s,%s,%s,%s,%s,%s)",
                            (u["id"], stamp, json.dumps(row), r["proba"], r["label"], r["confidence"], gen_code(used), name))
                ids.append(cur.lastrowid)
            cur.execute("SELECT * FROM analyses WHERE id IN (%s) ORDER BY id" % ",".join(["%s"] * len(ids)), ids)
            saved = [out(r) for r in cur.fetchall()]
        c.commit()
    except Exception:
        c.rollback()
        raise
    finally:
        c.close()
    return {"analyses": saved}


@app.get("/api/analyses")
def list_analyses(u=Depends(current_user)):
    rows = sql("SELECT * FROM analyses WHERE user_id=%s ORDER BY created DESC, id DESC", (u["id"],), "all")
    return {"analyses": [out(r) for r in rows]}


@app.delete("/api/analyses/{aid}")
def delete(aid: int, u=Depends(current_user)):
    n = sql("DELETE FROM analyses WHERE id=%s AND user_id=%s", (aid, u["id"]))
    if not n:
        raise HTTPException(404, "Analysis not found.")
    return {"ok": True}


@app.get("/api/analyses/{aid}/pdf")
def report(aid: int, u=Depends(current_user)):
    from reportlab.lib.colors import HexColor
    from reportlab.lib.pagesizes import A4
    from reportlab.pdfgen import canvas
    r = sql("SELECT * FROM analyses WHERE id=%s AND user_id=%s", (aid, u["id"]), "one")
    if not r:
        raise HTTPException(404, "Analysis not found.")
    a, buf = out(r), io.BytesIO()
    label = {"Bénin": "Benign", "Suspect": "Suspicious", "Indéterminé": "Undetermined"}.get(a["label"], a["label"])
    tone = HexColor({"Bénin": "#178a70", "Suspect": "#C23D6B", "Indéterminé": "#B7791F"}.get(a["label"], "#C93683"))
    PURPLE, INK, MUTED, LINE, SOFT = HexColor("#C93683"), HexColor("#35283D"), HexColor("#827487"), HexColor("#F0DCE8"), HexColor("#FFF7FA")
    p = canvas.Canvas(buf, pagesize=A4)
    w, h = A4
    for i in range(80):  # bandeau dégradé violet -> magenta
        t = i / 79
        p.setFillColorRGB(.910 - t * .385, .302 + t * .012, .608 + t * .114)
        p.rect(i * w / 80, h - 14, w / 80 + 1, 14, stroke=0, fill=1)
    logo = FRONT / "assets" / "logo.png"
    if logo.exists():
        p.drawImage(str(logo), 40, h - 108, width=105, height=70, mask="auto", preserveAspectRatio=True)
    p.setFillColor(PURPLE); p.setFont("Helvetica-Bold", 24); p.drawString(160, h - 70, "BreastCare AI")
    p.setFillColor(MUTED); p.setFont("Helvetica", 12); p.drawString(160, h - 88, "Cellular Analysis Report")
    p.setFont("Helvetica", 9); p.drawRightString(w - 40, h - 88, "Generated " + datetime.now().strftime("%d %b %Y, %H:%M"))
    p.setStrokeColor(LINE); p.line(40, h - 122, w - 40, h - 122)
    when = datetime.fromisoformat(a["created"]).strftime("%d %b %Y, %H:%M")
    for x, bw, title, val in ((40, 215, "PATIENT", a["patient"] or "-"), (265, 140, "ANALYSIS ID", a["code"]), (420, 135, "DATE", when)):
        val = val.encode("cp1252", "replace").decode("cp1252")  # polices PDF standard : alphabet latin
        p.setStrokeColor(LINE); p.setFillColor(SOFT); p.roundRect(x, h - 188, bw, 52, 8, stroke=1, fill=1)
        p.setFillColor(MUTED); p.setFont("Helvetica", 8); p.drawString(x + 12, h - 154, title)
        fs = 14
        while fs > 7 and p.stringWidth(val, "Helvetica-Bold", fs) > bw - 24:
            fs -= 1
        p.setFillColor(INK); p.setFont("Helvetica-Bold", fs); p.drawString(x + 12, h - 175, val)
    y = h - 300
    p.setStrokeColor(LINE); p.setFillColor(HexColor("#FFFFFF")); p.roundRect(40, y, 515, 92, 10, stroke=1, fill=1)
    p.setFillColor(MUTED); p.setFont("Helvetica", 8); p.drawString(58, y + 72, "PREDICTED RESULT"); p.drawString(310, y + 72, "CONFIDENCE SCORE")
    p.setFillColor(tone); p.setFont("Helvetica-Bold", 24); p.drawString(58, y + 44, label)
    p.setFillColor(INK); p.drawString(310, y + 44, f"{a['confidence'] * 100:.1f} %")
    p.setFillColor(LINE); p.roundRect(58, y + 16, 479, 8, 4, stroke=0, fill=1)
    p.setFillColor(PURPLE); p.roundRect(58, y + 16, max(8, 479 * a["confidence"]), 8, 4, stroke=0, fill=1)
    p.setFillColor(PURPLE); p.setFont("Helvetica-Bold", 13); p.drawString(40, h - 336, "Cellular Characteristics")
    for i, (f, v) in enumerate(zip(FEATURES, a["values"])):
        ry = h - 378 - i * 28
        if i % 2 == 0:
            p.setFillColor(SOFT); p.rect(40, ry - 8, 515, 28, stroke=0, fill=1)
        p.setFillColor(INK); p.setFont("Helvetica", 11); p.drawString(52, ry + 1, f)
        p.setFont("Helvetica-Bold", 11); p.drawString(260, ry + 1, "Not provided" if v is None else str(v))
        p.setFillColor(LINE); p.roundRect(320, ry + 1, 220, 6, 3, stroke=0, fill=1)
        if v:
            p.setFillColor(PURPLE); p.roundRect(320, ry + 1, 22 * v, 6, 3, stroke=0, fill=1)
    p.setStrokeColor(LINE); p.line(40, 52, w - 40, 52)
    p.setFillColor(MUTED); p.setFont("Helvetica", 8); p.drawString(40, 38, "Generated by BreastCare AI · Non-clinical use")
    p.drawRightString(w - 40, 38, a["code"])
    p.save()
    return Response(buf.getvalue(), media_type="application/pdf")


class NoCacheStatic(StaticFiles):
    """Sert le frontend sans cache navigateur : une modification de app.js / style.css est visible tout de suite."""
    async def get_response(self, path, scope):
        resp = await super().get_response(path, scope)
        resp.headers["Cache-Control"] = "no-store, max-age=0"
        return resp


if FRONT.exists():
    app.mount("/", NoCacheStatic(directory=FRONT, html=True), name="frontend")