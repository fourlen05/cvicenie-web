require("dotenv").config();

const express = require("express");
const mysql = require("mysql2");
const bcrypt = require("bcryptjs");
const cookieParser = require("cookie-parser");
const cors = require("cors");
const app = express();

app.use(express.json());
app.use(cookieParser());
app.use(express.static(__dirname));

const isProduction = process.env.NODE_ENV === "production";
const corsOrigin = (process.env.CORS_ORIGIN || "http://localhost:3000").replace(/\/+$/, "");

app.use(cors({
  origin(origin, callback) {
    if (!origin || origin === corsOrigin) return callback(null, true);
    callback(new Error("Povoleny origin neodpoveda CORS konfiguracii"));
  },
  credentials: true
}));

const db = mysql.createConnection({
  host: process.env.DB_HOST || "localhost",
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "",
  database: process.env.DB_NAME || "kniznica_db"
});

db.connect(error => {
  if (error) {
    if (isProduction) console.error("Databaza sa nepripojila");
    else console.error("Chyba databazy:", error);
  }
  else console.log("Databaza pripojena");
});

function getAuthenticatedUserId(req) {
  const userId = Number(req.cookies.user_id);
  return Number.isSafeInteger(userId) && userId > 0 ? userId : null;
}

function rollbackTransaction(res, status, message) {
  db.rollback(error => {
    if (error) console.error("Chyba pri vrateni transakcie:", error);
    res.status(status).send(message);
  });
}

app.get("/api/knihy", (req, res) => {
  const hladat = (req.query.hladat || "").trim();
  const zoradit = req.query.zoradit || "id";
  const smer = req.query.smer === "DESC" ? "DESC" : "ASC";

  // Whitelist povolenych stlpcov pre ORDER BY (ochrana pred SQL Injection)
  const povoleneStlpce = ["id", "nazov", "autor", "rok", "cena"];
  const stlpec = povoleneStlpce.includes(zoradit) ? zoradit : "id";
  let sql = "SELECT * FROM knihy";
  const parametre = [];

  if (hladat !== "") {
    sql += " WHERE nazov LIKE ? OR autor LIKE ?";
    parametre.push(`%${hladat}%`, `%${hladat}%`);
  }

  sql += ` ORDER BY ${stlpec} ${smer}`;
  db.query(sql, parametre, (error, knihy) => {
    if (error) return res.status(500).send("Chyba SQL");
    res.json(knihy);
  });
});

app.post("/api/knihy", (req, res) => {
  const { nazov, autor, rok, cena } = req.body;
  db.query("INSERT INTO knihy (nazov, autor, rok, cena) VALUES (?, ?, ?, ?)",
    [nazov, autor, rok, cena], error => {
      if (error) return res.status(500).send("Chyba SQL");
      res.send("Kniha pridana");
    });
});

app.delete("/api/knihy/:id", (req, res) => {
  db.query("DELETE FROM knihy WHERE id = ?", [req.params.id], error => {
    if (error) return res.status(500).send("Chyba SQL");
    res.send("Kniha vymazana");
  });
});

app.patch("/api/knihy/:id/cena", (req, res) => {
  const cena = Number((req.body || {}).cena);
  const knihaId = Number(req.params.id);
  if (!Number.isFinite(cena) || cena === 0) {
    return res.status(400).send("Neplatna zmena ceny");
  }
  if (!Number.isSafeInteger(knihaId) || knihaId < 1) {
    return res.status(400).send("Neplatne ID knihy");
  }

  db.beginTransaction(error => {
    if (error) return res.status(500).send("Chyba SQL");

    db.query("SELECT cena FROM knihy WHERE id = ? FOR UPDATE", [knihaId], (selectError, knihy) => {
      if (selectError) return rollbackTransaction(res, 500, "Chyba SQL");
      if (knihy.length === 0) return rollbackTransaction(res, 404, "Kniha neexistuje");

      const aktualnaCena = Number(knihy[0].cena);
      if (!Number.isFinite(aktualnaCena) || aktualnaCena + cena < 0) {
        return rollbackTransaction(res, 400, "Cena nemoze byt zaporna");
      }

      const sql = "UPDATE knihy SET cena = cena + ? WHERE id = ?";
      db.query(sql, [cena, knihaId], (updateError, vysledok) => {
        if (updateError) return rollbackTransaction(res, 500, "Chyba SQL");
        if (vysledok.affectedRows === 0) {
          return rollbackTransaction(res, 404, "Kniha neexistuje");
        }

        db.commit(commitError => {
          if (commitError) return rollbackTransaction(res, 500, "Chyba SQL");
          res.send("Cena zmenena");
        });
      });
    });
  });
});

app.put("/api/knihy/:id", (req, res) => {
  const { nazov, autor, rok} = req.body;
if(!nazov || !autor || !Number.isInteger(rok)) {
    return res.status(400).send("Neplatne udaje");
  }
  const sql = "UPDATE knihy SET nazov = ?, autor = ?, rok = ? WHERE id = ?";
  db.query(sql, [nazov, autor, rok, req.params.id], (error, vysledok) => {
    if (error) return res.status(500).send("Chyba SQL");
    if (vysledok.affectedRows === 0) return res.sendStatus(404);
    res.send("Kniha upravena");
  });
});

app.get("/api/pouzivatelia", (req, res) => {
  const sql = "SELECT id, meno, email FROM pouzivatelia ORDER BY id ASC";
  db.query(sql, (error, pouzivatelia) => {
    if (error) return res.status(500).send("Chyba SQL");
    res.json(pouzivatelia);
  });
});

app.post("/api/pouzivatelia", async (req, res) => {
  const { meno, email, heslo } = req.body || {};
  if (typeof meno !== "string" || !meno.trim()
    || typeof email !== "string" || !email.trim()
    || typeof heslo !== "string" || !heslo) {
    return res.status(400).send("Vyplnte meno, e-mail aj heslo");
  }
  if (heslo.length < 6) {
    return res.status(400).send("Heslo musi mat aspon 6 znakov");
  }

  try {
    const hesloHash = await bcrypt.hash(heslo, 10);
    const sql = "INSERT INTO pouzivatelia (meno, email, heslo_hash) VALUES (?, ?, ?)";
    db.query(sql, [meno.trim(), email.trim(), hesloHash], error => {
      if (error) {
        if (error.code === "ER_DUP_ENTRY") {
          return res.status(409).send("Pouzivatel s tymto e-mailom uz existuje");
        }
        return res.status(500).send("Chyba SQL");
      }
      res.status(201).send("Pouzivatel bol uspesne zaregistrovany");
    });
  } catch (error) {
    res.status(500).send("Chyba pri spracovani hesla");
  }
});

app.delete("/api/pouzivatelia/:id", (req, res) => {
  const sql = "DELETE FROM pouzivatelia WHERE id = ?";
  db.query(sql, [req.params.id], (error, vysledok) => {
    if (error) return res.status(500).send("Chyba SQL");
    if (vysledok.affectedRows === 0) return res.sendStatus(404);
    res.send("Pouzivatel vymazany");
  });
});

app.post("/api/prihlasenie", (req, res) => {
  const { email, heslo } = req.body || {};
  if (typeof email !== "string" || !email.trim()
    || typeof heslo !== "string" || !heslo) {
    return res.status(400).json({ sprava: "Zadajte e-mail aj heslo" });
  }

  const sql = "SELECT id, meno, email, heslo_hash FROM pouzivatelia WHERE email = ?";
  db.query(sql, [email.trim()], async (error, vysledok) => {
    if (error) return res.status(500).json({ sprava: "Chyba SQL" });
    if (vysledok.length === 0) {
      return res.status(401).json({ sprava: "Nespravny e-mail alebo heslo" });
    }

    try {
      const pouzivatel = vysledok[0];
      const zhoda = await bcrypt.compare(heslo, pouzivatel.heslo_hash);
      if (!zhoda) {
        return res.status(401).json({ sprava: "Nespravny e-mail alebo heslo" });
      }

      res.cookie("user_id", pouzivatel.id, {
        httpOnly: true,
        sameSite: "lax",
        secure: isProduction,
        maxAge: 3600000,
        path: "/"
      });

      res.json({
        sprava: "Prihlasenie uspesne",
        pouzivatel: {
          id: pouzivatel.id,
          meno: pouzivatel.meno,
          email: pouzivatel.email
        }
      });
    } catch (error) {
      res.status(500).json({ sprava: "Chyba pri spracovani hesla" });
    }
  });
});

app.get("/api/me", (req, res) => {
  const pouzivatelId = getAuthenticatedUserId(req);
  if (!pouzivatelId) {
    return res.json({ prihlaseny: false });
  }

  const sql = "SELECT id, meno, email FROM pouzivatelia WHERE id = ?";
  db.query(sql, [pouzivatelId], (error, pouzivatelia) => {
    if (error) return res.status(500).json({ sprava: "Chyba SQL" });
    if (pouzivatelia.length === 0) {
      res.clearCookie("user_id", { path: "/" });
      return res.json({ prihlaseny: false });
    }

    res.json({ prihlaseny: true, pouzivatel: pouzivatelia[0] });
  });
});

app.post("/api/odhlasenie", (req, res) => {
  res.clearCookie("user_id", { path: "/" });
  res.json({ sprava: "Odhlasenie uspesne" });
});

app.post("/api/vypozicky", (req, res) => {
  const userId = getAuthenticatedUserId(req);
  if (!userId) return res.status(401).send("Pre vypozicku sa musite prihlasit");

  const knihaId = Number((req.body || {}).kniha_id);
  if (!Number.isSafeInteger(knihaId) || knihaId < 1) {
    return res.status(400).send("Neplatne ID knihy");
  }

  db.beginTransaction(error => {
    if (error) return res.status(500).send("Chyba SQL");

    const sqlUpdate = "UPDATE knihy SET pocet_kusov = pocet_kusov - 1 WHERE id = ? AND pocet_kusov > 0";
    db.query(sqlUpdate, [knihaId], (updateError, vysledok) => {
      if (updateError) return rollbackTransaction(res, 500, "Chyba SQL");
      if (vysledok.affectedRows === 0) {
        return rollbackTransaction(res, 400, "Kniha nie je na sklade");
      }

      const sqlInsert = "INSERT INTO vypozicky (pouzivatel_id, kniha_id, datum_vypozicky) VALUES (?, ?, CURDATE())";
      db.query(sqlInsert, [userId, knihaId], insertError => {
        if (insertError) {
          return rollbackTransaction(res, 500, "Chyba pri zapise vypozicky");
        }

        db.commit(commitError => {
          if (commitError) return rollbackTransaction(res, 500, "Chyba SQL");
          res.status(201).send("Kniha bola uspesne pozicana");
        });
      });
    });
  });
});

app.patch("/api/vypozicky/:id/vratit", (req, res) => {
  const userId = getAuthenticatedUserId(req);
  if (!userId) return res.status(401).send("Nie ste prihlaseny");

  const vypozickaId = Number(req.params.id);
  if (!Number.isSafeInteger(vypozickaId) || vypozickaId < 1) {
    return res.status(400).send("Neplatne ID vypozicky");
  }

  db.beginTransaction(error => {
    if (error) return res.status(500).send("Chyba SQL");

    const sqlSelect = "SELECT kniha_id FROM vypozicky WHERE id = ? AND pouzivatel_id = ? AND vratena = FALSE FOR UPDATE";
    db.query(sqlSelect, [vypozickaId, userId], (selectError, riadky) => {
      if (selectError) return rollbackTransaction(res, 500, "Chyba SQL");
      if (riadky.length === 0) {
        return rollbackTransaction(res, 404, "Aktivna vypozicka neexistuje");
      }

      const knihaId = riadky[0].kniha_id;
      const sqlUpdateVypozicky = "UPDATE vypozicky SET vratena = TRUE WHERE id = ? AND pouzivatel_id = ? AND vratena = FALSE";
      db.query(sqlUpdateVypozicky, [vypozickaId, userId], (loanError, vysledok) => {
        if (loanError) return rollbackTransaction(res, 500, "Chyba SQL");
        if (vysledok.affectedRows === 0) {
          return rollbackTransaction(res, 404, "Aktivna vypozicka neexistuje");
        }

        const sqlUpdateKnihy = "UPDATE knihy SET pocet_kusov = pocet_kusov + 1 WHERE id = ?";
        db.query(sqlUpdateKnihy, [knihaId], (bookError, bookResult) => {
          if (bookError) return rollbackTransaction(res, 500, "Chyba SQL");
          if (bookResult.affectedRows === 0) {
            return rollbackTransaction(res, 404, "Kniha neexistuje");
          }

          db.commit(commitError => {
            if (commitError) return rollbackTransaction(res, 500, "Chyba SQL");
            res.send("Kniha vratena");
          });
        });
      });
    });
  });
});

app.delete("/api/vypozicky/vratene", (req, res) => {
  const userId = getAuthenticatedUserId(req);
  if (!userId) return res.status(401).send("Nie ste prihlaseny");

  const sql = "DELETE FROM vypozicky WHERE pouzivatel_id = ? AND vratena = TRUE";
  db.query(sql, [userId], (error, vysledok) => {
    if (error) return res.status(500).send("Chyba SQL");
    res.send(`Pocet vymazanych zaznamov: ${vysledok.affectedRows}`);
  });
});

app.get("/api/vystupy/:typ", (req, res) => {
  let sql;
  let parametre = [];

  switch (req.params.typ) {
    case "lacne-dostupne":
      sql = `SELECT id, nazov, autor, cena, pocet_kusov
        FROM knihy
        WHERE pocet_kusov > 0 AND cena <= 15.00
        ORDER BY cena ASC`;
      break;
    case "tolkien-herbert":
      sql = `SELECT id, nazov, autor, rok, cena
        FROM knihy
        WHERE (autor LIKE '%Tolkien%' OR autor LIKE '%Herbert%') AND rok > 1950
        ORDER BY rok ASC`;
      break;
    case "scifi-fantasy-obdobie":
      sql = `SELECT nazov, autor, kategoria, rok, cena
        FROM knihy
        WHERE kategoria IN ('Sci-Fi', 'Fantasy') AND rok BETWEEN 1935 AND 1985
        ORDER BY kategoria ASC, cena DESC`;
      break;
    case "rizikove-vypozicky":
      sql = `SELECT id, pouzivatel_id, kniha_id, datum_vypozicky, poznamka
        FROM vypozicky
        WHERE vratena = FALSE
          AND (poznamka IS NOT NULL OR datum_vypozicky < '2026-11-20')
        ORDER BY datum_vypozicky ASC`;
      break;
    case "moje-vypozicky": {
      const userId = getAuthenticatedUserId(req);
      if (!userId) return res.status(401).send("Pre zobrazenie vasich vypoziciek sa prihlaste");

      sql = `SELECT v.id AS vypozicka_id, k.nazov, k.autor, v.datum_vypozicky, v.vratena
        FROM vypozicky v
        JOIN knihy k ON v.kniha_id = k.id
        WHERE v.pouzivatel_id = ?
        ORDER BY v.vratena ASC, v.datum_vypozicky DESC`;
      parametre = [userId];
      break;
    }
    default:
      return res.status(400).send("Neznamy typ vystupu");
  }

  db.query(sql, parametre, (error, riadky) => {
    if (error) {
      if (!isProduction) console.error("Chyba SQL:", error);
      return res.status(500).send("Chyba SQL");
    }
    res.json(riadky);
  });
});

app.get("/health", (req, res) => {
  db.query("SELECT 1 AS stav", (error) => {
    if (error) {
      if (!isProduction) console.error("Healthcheck - chyba databazy:", error);
      return res.status(503).json({
        stav: "chyba",
        aplikacia: "nedostupna",
        databaza: "nedostupna"
      });
    }

    res.status(200).json({
      stav: "ok",
      aplikacia: "dostupna",
      databaza: "dostupna"
    });
  });
});

app.use((req, res) => {
  res.status(404).sendFile(__dirname + "/404.html");
});

const port = Number(process.env.PORT || 3000);
app.listen(port, () => console.log(`Server bezi na porte ${port}`));
