//npm install express --save
const express = require("express");
//npm install mysql2 --save
const mysql = require("mysql2");
//npm install cors --save
const cors = require("cors");

const app = express();

const port = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

//Host, user, password database
const connection = mysql.createConnection({
    //process.env.KEYWORD
    host: process.env.DBHOST,
    user: process.env.DBUSER,
    password: process.env.DBPASSWORD,
    database: process.env.DBDATABASE
});

app.listen(port, () =>{
    console.log(`Application is now running on port ${port}`);
});


// Henter steder. Alle filtre er valgfrie query-parametre, fx
//   /steder?ost=Comté&minScore=5&by=Nørrebro&soeg=bager&sorter=pris_bmo
app.get("/steder", (req, res) => {
    const ost = req.query.ost;
    const minScore = req.query.minScore;
    const by = req.query.by;
    const soeg = req.query.soeg;

    let sql = `
        SELECT d.id, d.\`Navn\`, d.\`By\`, d.\`BMO_Score\`, d.\`KIT_Score\`, d.\`Oste_type\`,
               d.\`Pris_BMO\`, d.\`Link\`, k.lat, k.lng
        FROM bmo_data d
                 LEFT JOIN bmo_koordinater k ON k.sted_id = d.id
        WHERE d.\`IsNewest\` = 1
    `;

    // Værdierne til ?'erne i SQL'en – i samme rækkefølge som ?'erne
    const vaerdier = [];

    // Hvert filter tilføjes kun, hvis klienten har sendt det
    if (ost) {
        sql += " AND d.`Oste_type` = ?";
        vaerdier.push(ost);
    }

    if (minScore) {
        sql += " AND d.`BMO_Score` >= ?";
        vaerdier.push(minScore);
    }

    if (by) {
        sql += " AND d.`By` = ?";
        vaerdier.push(by);
    }

    if (soeg) {
        sql += " AND d.`Navn` LIKE ?";
        vaerdier.push("%" + soeg + "%");
    }

    // Sortering. Kolonnenavne kan ikke sendes med ?, så vi vælger
    // ORDER BY med if/else – kun de muligheder, vi selv har skrevet, er tilladt
    const sorter = req.query.sorter;

    if (sorter === "navn") {
        sql += " ORDER BY d.`Navn`";
    } else if (sorter === "kit_score") {
        sql += " ORDER BY d.`KIT_Score` DESC";
    } else if (sorter === "pris_bmo") {
        // Steder uden pris (NULL) kommer sidst
        sql += " ORDER BY d.`Pris_BMO` IS NULL, d.`Pris_BMO`";
    } else if (sorter === "besoegt_den") {
        sql += " ORDER BY d.`Besøgt den` DESC";
    } else {
        sql += " ORDER BY d.`BMO_Score` DESC";
    }

    connection.query(sql, vaerdier, (err, results) => {
        if (err) {
            console.error(err);
            res.status(500).send({ fejl: "Kunne ikke hente steder" });
            return;
        }
        res.send(results);
    });
});


// Henter alle ostetyper til ost-dropdowns på kortet og "Alle steder".
// GROUP BY samler ens ostetyper i én række, så der ikke kommer dubletter
app.get("/oste", (req, res) => {
    const sql = `
        SELECT \`Oste_type\`
        FROM bmo_data
        WHERE \`IsNewest\` = 1
        GROUP BY \`Oste_type\`
        ORDER BY \`Oste_type\`
    `;

    connection.query(sql, (err, results) => {
        if (err) {
            console.error(err);
            res.status(500).send({ fejl: "Kunne ikke hente oste" });
            return;
        }
        res.send(results);
    });
});


// Henter alle bydele/byer til bydel-dropdown'en på "Alle steder".
// GROUP BY samler ens byer i én række, så der ikke kommer dubletter
app.get("/byer", (req, res) => {
    const sql = `
        SELECT \`By\`
        FROM bmo_data
        WHERE \`IsNewest\` = 1
        GROUP BY \`By\`
        ORDER BY \`By\`
    `;

    connection.query(sql, (err, results) => {
        if (err) {
            console.error(err);
            res.status(500).send({ fejl: "Kunne ikke hente byer" });
            return;
        }
        res.send(results);
    });
});
// ===== STATISTIK TIL "DET NØRDEDE HJØRNE" =====

// 1) Nøgletal: antal steder, gennemsnit, bedste score og laveste pris
app.get("/statistik/noegletal", (req, res) => {
    const sql = `
        SELECT COUNT(*)                  AS antal,
               ROUND(AVG(\`BMO_Score\`), 1) AS gennemsnit,
               MAX(\`BMO_Score\`)          AS hoejeste,
               MIN(\`Pris_BMO\`)           AS billigste
        FROM bmo_data
        WHERE \`IsNewest\` = 1
    `;

    connection.query(sql, (err, results) => {
        if (err) {
            console.error(err);
            res.status(500).send({ fejl: "Kunne ikke hente nøgletal" });
            return;
        }
        // Der kommer kun én række, så vi sender den uden array
        res.send(results[0]);
    });
});


// 2) Pris mod score: ét punkt pr. sted, der har en kendt pris
app.get("/statistik/pris-score", (req, res) => {
    const sql = `
        SELECT \`Navn\`, \`Pris_BMO\`, \`BMO_Score\`
        FROM bmo_data
        WHERE \`IsNewest\` = 1
          AND \`Pris_BMO\` IS NOT NULL
    `;

    connection.query(sql, (err, results) => {
        if (err) {
            console.error(err);
            res.status(500).send({ fejl: "Kunne ikke hente pris og score" });
            return;
        }
        res.send(results);
    });
});


// 3) Gennemsnitlig BMO-score pr. bydel.
//    Kun bydele med mindst 3 steder, så ét enkelt sted ikke afgør det
app.get("/statistik/bydele", (req, res) => {
    const sql = `
        SELECT \`By\`,
               COUNT(*)                  AS antal,
               ROUND(AVG(\`BMO_Score\`), 2) AS gennemsnit
        FROM bmo_data
        WHERE \`IsNewest\` = 1
        GROUP BY \`By\`
        HAVING COUNT(*) >= 3
        ORDER BY gennemsnit DESC
    `;

    connection.query(sql, (err, results) => {
        if (err) {
            console.error(err);
            res.status(500).send({ fejl: "Kunne ikke hente bydele" });
            return;
        }
        res.send(results);
    });
});


// 4) Gennemsnitlig BMO-score pr. ostetype.
//    "Ukendt" tages ikke med, og kun oste, der er brugt mindst 3 steder
app.get("/statistik/oste", (req, res) => {
    const sql = `
        SELECT \`Oste_type\`,
               COUNT(*)                  AS antal,
               ROUND(AVG(\`BMO_Score\`), 2) AS gennemsnit
        FROM bmo_data
        WHERE \`IsNewest\` = 1
          AND \`Oste_type\` <> 'Ukendt'
        GROUP BY \`Oste_type\`
        HAVING COUNT(*) >= 3
        ORDER BY gennemsnit DESC
    `;

    connection.query(sql, (err, results) => {
        if (err) {
            console.error(err);
            res.status(500).send({ fejl: "Kunne ikke hente oste" });
            return;
        }
        res.send(results);
    });
});
// ===== BRUGERKARAKTERER =====

// Gemmer en brugers karakter for et sted.
// Klienten sender JSON i body, fx:
//   { "sted_id": 16, "bolle": 5, "smor": 4, "ost": 6, "kaffe": 3, "sodt": 4 }
app.post("/karakter", (req, res) => {
    const stedId = req.body.sted_id;
    const bolle = req.body.bolle;
    const smor = req.body.smor;
    const ost = req.body.ost;
    const kaffe = req.body.kaffe;
    const sodt = req.body.sodt;

    // Tjek at alle karakterer er sendt med og ligger mellem 1 og 6
    const karakterer = [bolle, smor, ost, kaffe, sodt];

    if (!stedId) {
        res.status(400).send({ fejl: "Du skal vælge et sted" });
        return;
    }

    for (const karakter of karakterer) {
        if (karakter === undefined || karakter < 1 || karakter > 6) {
            res.status(400).send({ fejl: "Alle karakterer skal være mellem 1 og 6" });
            return;
        }
    }

    const sql = `
        INSERT INTO brugerkarakter (sted_id, \`Bolle\`, \`Smør\`, \`Ost\`, \`Kaffe\`, \`Sødt\`)
        VALUES (?, ?, ?, ?, ?, ?)
    `;

    connection.query(sql, [stedId, bolle, smor, ost, kaffe, sodt], (err, results) => {
        if (err) {
            console.error(err);
            res.status(500).send({ fejl: "Kunne ikke gemme din karakter" });
            return;
        }
        res.send({ besked: "Tak for din karakter!", id: results.insertId });
    });
});


// Sammenligner BMO's score med brugernes gennemsnit for ét sted, fx
//   /karakter?sted_id=16
// Brugernes score regnes med samme formel som BMO-scoren:
//   (3 × Bolle + 2 × Ost + 1 × Smør) / 6 − (højeste − laveste) / 12
app.get("/karakter", (req, res) => {
    const stedId = req.query.sted_id;

    const sql = `
        SELECT d.id,
               d.\`Navn\`,
               d.\`BMO_Score\`,
               COUNT(b.id) AS antal,
               ROUND(AVG(
                   (3 * b.\`Bolle\` + 2 * b.\`Ost\` + b.\`Smør\`) / 6
                   - (GREATEST(b.\`Bolle\`, b.\`Ost\`, b.\`Smør\`) - LEAST(b.\`Bolle\`, b.\`Ost\`, b.\`Smør\`)) / 12
               ), 1) AS community_score
        FROM bmo_data d
                 LEFT JOIN brugerkarakter b ON b.sted_id = d.id
        WHERE d.id = ?
        GROUP BY d.id, d.\`Navn\`, d.\`BMO_Score\`
    `;

    connection.query(sql, [stedId], (err, results) => {
        if (err) {
            console.error(err);
            res.status(500).send({ fejl: "Kunne ikke hente karakterer" });
            return;
        }
        if (results.length === 0) {
            res.status(404).send({ fejl: "Stedet findes ikke" });
            return;
        }
        res.send(results[0]);
    });
});
// ===== BOLLEJAGTEN =====

// Byer og bydele, der hører til hvert område i quizzen
const KOEBENHAVN = ["Nørrebro", "Østerbro", "Indre by", "Frederiksberg", "Amager", "Vesterbro",
    "Nordvest", "Valby", "Sydhavn", "Christianshavn", "Reffen", "Kastrup", "Kastrup Lufthavn",
    "Charlottenlund", "Lyngby", "Hørsholm"];
const UDLANDET = ["Rom", "Paris", "Oaxaca", "Nuuk", "Dunkerque", "Berlin", "Bali"];

// Finder de 5 steder, der passer bedst til brugerens svar, fx
//   /jagt?omraade=københavn&ost=comté&vigtigst=bolle&pris=40&kaffe=kit&kraesen=4
//
// Match-procenten regnes sådan (max 100):
//   score / 6 × 70   – stedets BMO- eller KIT-score
// + vigtigst / 6 × 20 – karakteren for det, brugeren synes er vigtigst
// + 10                – hvis osten er den, brugeren valgte
app.get("/jagt", (req, res) => {
    const omraade = req.query.omraade;
    const ost = req.query.ost;
    const vigtigst = req.query.vigtigst;
    const pris = req.query.pris;
    const kaffe = req.query.kaffe;
    const kraesen = req.query.kraesen;

    // Kolonnenavne vælges med if/else, så kun vores egne kolonner kan bruges.
    // De sendes til SQL'en med ?? (et kolonnenavn), og værdier med ? (som før)
    let scoreKolonne = "BMO_Score";
    if (kaffe === "kit") {
        scoreKolonne = "KIT_Score";
    }

    let vigtigKolonne = "Bolle";
    if (vigtigst === "ost") {
        vigtigKolonne = "Ost";
    } else if (vigtigst === "smor") {
        vigtigKolonne = "Smør";
    } else if (vigtigst === "sodt") {
        vigtigKolonne = "Sødt";
    }

    // "Overrask mig" (eller intet svar) = alle oste tæller som et match
    let ostMoenster = "%";
    if (ost && ost !== "alle") {
        ostMoenster = "%" + ost + "%";
    }

    let sql = `
        SELECT d.id, d.\`Navn\`, d.\`By\`, d.\`Bolle\`, d.\`Smør\`, d.\`Ost\`, d.\`Kaffe\`, d.\`Sødt\`,
               d.\`BMO_Score\`, d.\`KIT_Score\`, d.\`Oste_type\`, d.\`Pris_BMO\`, d.\`Link\`,
               ROUND(
                   d.?? / 6 * 70
                   + d.?? / 6 * 20
                   + (d.\`Oste_type\` LIKE ?) * 10
               ) AS match_procent
        FROM bmo_data d
        WHERE d.\`IsNewest\` = 1
    `;

    // Værdierne skal stå i samme rækkefølge som ?? og ? i SQL'en.
    // De tre første står i SELECT: score-kolonnen, den vigtigste kolonne og osten
    const vaerdier = [scoreKolonne, vigtigKolonne, ostMoenster];

    if (omraade === "københavn") {
        sql += " AND d.`By` IN (?)";
        vaerdier.push(KOEBENHAVN);
    } else if (omraade === "aarhus") {
        sql += " AND d.`By` = 'Aarhus'";
    } else if (omraade === "andet") {
        // Resten af Danmark: hverken København, Aarhus eller udlandet
        sql += " AND d.`By` NOT IN (?) AND d.`By` <> 'Aarhus' AND d.`By` NOT IN (?)";
        vaerdier.push(KOEBENHAVN);
        vaerdier.push(UDLANDET);
    }

    if (pris && pris !== "alle") {
        sql += " AND d.`Pris_BMO` <= ?";
        vaerdier.push(pris);
    }

    if (kraesen) {
        sql += " AND d.?? >= ?";
        vaerdier.push(scoreKolonne);
        vaerdier.push(kraesen);
    }

    sql += " ORDER BY match_procent DESC, d.?? DESC LIMIT 5";
    vaerdier.push(scoreKolonne);

    connection.query(sql, vaerdier, (err, results) => {
        if (err) {
            console.error(err);
            res.status(500).send({ fejl: "Kunne ikke finde dine boller" });
            return;
        }
        res.send(results);
    });
});


// ===== FORSLAG TIL NYE STEDER =====

// Gemmer et forslag fra formularen på "Giv din karakter".
// Klienten sender JSON i body, fx:
//   { "navn": "Bageriet X", "bydel": "Valby", "hvorfor": "Bedste bolle i byen" }
app.post("/forslag", (req, res) => {
    const navn = req.body.navn;
    const bydel = req.body.bydel;
    const hvorfor = req.body.hvorfor;

    // Navn og bydel skal udfyldes – "hvorfor" må gerne være tom
    if (!navn || !bydel) {
        res.status(400).send({ fejl: "Skriv både stedets navn og by eller bydel" });
        return;
    }

    const sql = `
        INSERT INTO forslag (navn, bydel, hvorfor)
        VALUES (?, ?, ?)
    `;

    connection.query(sql, [navn, bydel, hvorfor], (err, results) => {
        if (err) {
            console.error(err);
            res.status(500).send({ fejl: "Kunne ikke gemme dit forslag" });
            return;
        }
        res.send({ besked: "Tak for dit forslag! Vi tager forbi og smager.", id: results.insertId });
    });
});